<?php
namespace App\Http\Controllers;

use App\Models\Project;
use App\Services\ProjectService;
use App\Services\NewProjectIdentity;
use App\Services\AuditWriter;
use App\Services\ProjectPresenter;
use App\Services\ProjectActionService;
use App\Services\DrawingAssetService;
use App\Services\SampleAssetService;
use App\Support\ApiResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class ProjectController extends Controller {
    public function index(ProjectPresenter $presenter) {
        $creationSequence = DB::table('audit_events')->selectRaw('MIN(id)')
            ->whereColumn('audit_events.project_id', 'projects.id');
        return ApiResponse::success(['projects' => Project::with(['mainData','workflow','history'])
            ->orderByDesc('created_at')->orderByDesc($creationSequence)->orderByDesc('id')
            ->get()->map(fn ($project) => $presenter->order($project))->all()]);
    }
    public function show(Project $project, ProjectPresenter $presenter) {
        return ApiResponse::success(['project' => $presenter->order($project)]);
    }
    public function store(Request $request, ProjectService $service, AuditWriter $audit, ProjectPresenter $presenter, DrawingAssetService $files, NewProjectIdentity $identity) {
        if (is_string($request->input('payload'))) $request->merge(json_decode($request->input('payload'), true) ?: []);
        $input = $request->validate([
            'saveMode' => ['nullable', Rule::in(['draft'])],
            'requestKey' => 'nullable|uuid',
            'entryType' => ['required', Rule::in(['new','version_up'])],
            'previousProjectCode' => 'nullable|string|max:128',
            'preparationType' => ['present', 'nullable', Rule::in(['converting','offset',''])],
            'convertingRoute' => ['nullable', Rule::in(['by_design','by_production'])],
            'pic' => 'nullable|string|max:160',
            'projectDate' => 'nullable|date_format:Y-m-d',
            'deadline' => 'nullable|date_format:Y-m-d',
            'drawingLink' => 'nullable|string|max:2048',
            'mainData' => 'required|array',
            'designFile' => 'nullable|file',
        ]);
        $input = array_merge(['previousProjectCode' => '', 'convertingRoute' => '', 'pic' => '', 'projectDate' => '', 'deadline' => '', 'drawingLink' => ''], $input);
        $saveDraft = ($input['saveMode'] ?? '') === 'draft';
        if ($saveDraft && $input['entryType'] !== 'new') return ApiResponse::error('validation_error', 'Version Up cannot be saved as Draft.', 422);
        if (! $saveDraft && ! in_array($input['preparationType'], ['converting', 'offset'], true)) return ApiResponse::error('validation_error', 'Preparation type is required.', 422);
        if ($saveDraft && ! in_array($input['preparationType'], [null, '', 'converting', 'offset'], true)) return ApiResponse::error('validation_error', 'Invalid preparation type.', 422);
        if ($saveDraft && ($input['convertingRoute'] ?? '') !== '' && ($input['preparationType'] !== 'converting' || ! in_array($input['convertingRoute'], ['by_design', 'by_production'], true)))
            return ApiResponse::error('validation_error', 'Invalid converting route.', 422);
        if ($input['entryType'] === 'version_up' && empty($input['previousProjectCode'])) return ApiResponse::error('validation_error', 'Previous project code is required.', 422);
        if ($input['entryType'] === 'version_up' && empty($input['requestKey'])) return ApiResponse::error('validation_error', 'Request key is required for Version Up.', 422);
        if (! $saveDraft && $input['preparationType'] === 'converting' && empty($input['convertingRoute'])) return ApiResponse::error('validation_error', 'Converting route is required.', 422);
        if ($saveDraft) {
            foreach (['custName', 'component'] as $key) if (! is_string($input['mainData'][$key] ?? null) || trim($input['mainData'][$key]) === '')
                return ApiResponse::error('validation_error', "$key is required for a Draft.", 422);
        } else $service->validateFormMainData($input['mainData'], $input['preparationType']);
        $newPaths = [];
        try {
            $project = $identity->runLocked(function () use ($input, $request, $service, $audit, $files, $saveDraft, &$newPaths) {
                return DB::transaction(function () use ($input, $request, $service, $audit, $files, $saveDraft, &$newPaths) {
            if ($input['entryType'] === 'version_up') {
                $key = 'version-up:'.hash('sha256', $request->user()->id.'|'.$input['requestKey']);
                $fingerprint = hash('sha256', json_encode([
                    $input['previousProjectCode'], $input['preparationType'], $input['convertingRoute'],
                    $input['mainData'], $input['pic'], $input['projectDate'], $input['deadline'], $input['drawingLink'],
                    ! empty($input['designFile']) ? hash_file('sha256', $input['designFile']->getRealPath()) : null,
                ]));
                $prior = DB::table('audit_events')->where('idempotency_key', $key)->first();
                if ($prior) {
                    if ($prior->request_fingerprint !== $fingerprint) abort(409, 'Request key was already used for different project data.');
                    return Project::with(['mainData', 'workflow', 'history'])->findOrFail($prior->project_id);
                }
            }
            if ($input['entryType'] === 'new' && (! $saveDraft || is_string($input['mainData']['partNo'] ?? null) && trim($input['mainData']['partNo']) !== '')) app(NewProjectIdentity::class)->assertAvailable($input['mainData']);
            $project = $saveDraft ? $service->createManualDraft($input, $request->user()) : $service->create($input, $request->user());
            $audit->write($request->user(), 'project', $project->id, $saveDraft ? 'manual_draft_created' : 'created', ['project_no' => $project->project_no], $project->id);
            if (! empty($input['designFile'])) {
                $asset = $files->store($input['designFile'], $request->user());
                $newPaths[] = $asset->storage_key;
                $project = $files->attach($project, $asset, $request->user(), $audit);
            }
            if ($input['entryType'] === 'version_up') DB::table('audit_events')->insert([
                'project_id' => $project->id, 'entity_type' => 'project', 'entity_id' => $project->id,
                'action' => 'version_up_request', 'actor_user_id' => $request->user()->id,
                'actor_name' => $request->user()->name, 'occurred_at' => now(),
                'idempotency_key' => $key, 'request_fingerprint' => $fingerprint,
            ]);
            return $project;
                });
            });
        } catch (\Throwable $error) {
            foreach ($newPaths as $path) Storage::disk('private')->delete($path);
            throw $error;
        }
        return ApiResponse::success(['project' => $presenter->order($project)], 201);
    }
    public function action(Request $request, Project $project, ProjectActionService $service, AuditWriter $audit, ProjectPresenter $presenter, DrawingAssetService $files, SampleAssetService $samples) {
        if (is_string($request->input('values'))) $request->merge(['values' => json_decode($request->input('values'), true)]);
        $data = $request->validate(['action' => 'required|string|max:40', 'lockVersion' => 'required|integer|min:0', 'values' => 'present|array', 'designFile' => 'nullable|file',
            'faFiles' => 'nullable|array', 'faFiles.*' => 'file|max:10240', 'sampleFile' => 'nullable|file|max:1024']);
        if (! empty($data['designFile']) && ! in_array($data['action'], ['edit','submit_drawing','draft_save','draft_activate'], true)) return ApiResponse::error('validation_error', 'Drawing upload is unavailable for this action.', 422);
        if (! empty($data['designFile'])) Gate::authorize('drawing.update');
        if (! empty($data['faFiles']) && $data['action'] !== 'fa_save') return ApiResponse::error('validation_error', 'FA files require fa_save.', 422);
        if (! empty($data['sampleFile']) && ! in_array($data['action'], ['sample_decision','sample_revision'], true)) return ApiResponse::error('validation_error', 'Sample file requires a decision.', 422);
        if (! empty($data['sampleFile'])) Gate::authorize('sample.upload');
        $newPaths = [];
        try {
            $perform = function () use ($request, $project, $service, $audit, $files, $samples, $data, &$newPaths) {
                return DB::transaction(function () use ($request, $project, $service, $audit, $files, $samples, $data, &$newPaths) {
                $values = $data['values'];
                $version = (int) $data['lockVersion'];
                if (! empty($data['sampleFile'])) {
                    $locked = Project::with(['workflow','history'])->lockForUpdate()->findOrFail($project->id);
                    if ($locked->lock_version !== $version) abort(409, 'Project changed. Reload and try again.');
                    $asset = $files->store($data['sampleFile'], $request->user(), 'sample');
                    $newPaths[] = $asset->storage_key;
                    $samples->attach($locked, $asset, $request->user(), $audit, true);
                }
                if ($data['action'] === 'fa_save') {
                    $uploaded = [];
                    foreach ($data['faFiles'] ?? [] as $index => $file) {
                        $path = $file->getRealPath();
                        $checksum = $path ? hash_file('sha256', $path) : false;
                        $existing = $checksum ? DB::table('fa_report_files as f')
                            ->join('fa_report_versions as v', 'v.id', '=', 'f.fa_report_version_id')
                            ->join('file_assets as a', 'a.id', '=', 'f.file_asset_id')
                            ->where('v.project_id', $project->id)->where('a.source_kind', 'fa')
                            ->where('a.original_name', $file->getClientOriginalName())
                            ->where('a.sha256', $checksum)->where('a.size_bytes', $file->getSize())
                            ->orderByDesc('v.revision_no')->first(['a.id', 'a.storage_disk', 'a.storage_key', 'a.size_bytes']) : null;
                        if ($existing && $existing->storage_disk === 'private' && Storage::disk('private')->exists($existing->storage_key)
                            && Storage::disk('private')->size($existing->storage_key) === (int) $existing->size_bytes) {
                            $uploaded[$index] = $existing->id;
                            continue;
                        }
                        $asset = $files->store($file, $request->user(), 'fa');
                        $newPaths[] = $asset->storage_key;
                        $uploaded[$index] = $asset->id;
                    }
                    $used = [];
                    if (! isset($values['files']) || ! is_array($values['files'])) abort(422, 'Invalid FA file list.');
                    foreach ($values['files'] as &$entry) {
                        if (array_key_exists('uploadIndex', $entry)) {
                            $index = $entry['uploadIndex'];
                            if (! is_int($index) || ! isset($uploaded[$index]) || isset($used[$index])) abort(422, 'Invalid uploaded file reference.');
                            $entry['assetId'] = $uploaded[$index]; $used[$index] = true;
                        }
                    }
                    unset($entry);
                    if (count($used) !== count($uploaded)) abort(422, 'Unused FA file upload.');
                    $values['_newAssetIds'] = array_values($uploaded);
                }
                if ($data['action'] === 'submit_drawing' && ! empty($data['designFile']))
                    $values['drawingLink'] = rtrim(config('app.url'), '/').'/api/v1/projects/'.rawurlencode($project->id).'/drawing';
                $updated = $service->act($project->id, $request->user(), $version, $data['action'], $values, $audit);
                if (! empty($data['designFile'])) {
                    $asset = $files->store($data['designFile'], $request->user());
                    $newPaths[] = $asset->storage_key;
                    $updated = $files->attach($updated, $asset, $request->user(), $audit, $data['action'] === 'submit_drawing');
                }
                return $updated;
                });
            };
            $updated = in_array($data['action'], ['draft_save', 'draft_activate'], true)
                ? app(NewProjectIdentity::class)->runLocked($perform) : $perform();
        } catch (\Throwable $error) {
            foreach ($newPaths as $path) Storage::disk('private')->delete($path);
            throw $error;
        }
        return ApiResponse::success(['project' => $presenter->order($updated)]);
    }
    public function standalone(Request $request, ProjectService $service, AuditWriter $audit, ProjectPresenter $presenter) {
        $input = $request->validate([
            'kind' => ['required', Rule::in(['tooling','rubber'])], 'continueWorkflow' => 'required|boolean',
            'customer' => 'required|string|max:255', 'product' => 'required|string|max:255',
            'partNo' => 'nullable|string|max:255', 'material' => 'nullable|string|max:255',
            'priority' => ['required', Rule::in(['High','Medium','Low'])], 'pic' => 'nullable|string|max:160',
            'projectDate' => 'nullable|date_format:Y-m-d', 'deadline' => 'nullable|date_format:Y-m-d',
            'description' => 'nullable|string', 'requirement' => 'required|array',
        ]);
        $project = DB::transaction(function () use ($input, $request, $service, $audit) {
            $project = $service->createStandalone($input['kind'], $input, $input['continueWorkflow'], $request->user());
            $audit->write($request->user(), 'project', $project->id, 'standalone_created', ['kind' => $input['kind']], $project->id);
            return $project;
        });
        return ApiResponse::success(['project' => $presenter->order($project)], 201);
    }
}
