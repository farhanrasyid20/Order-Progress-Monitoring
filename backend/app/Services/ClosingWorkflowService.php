<?php
namespace App\Services;

use App\Models\Project;
use App\Models\User;
use App\Models\FileAsset;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class ClosingWorkflowService {
    private const STAGES = [
        'fa-report' => ['FA Report','Waiting for FA Report','info',95,'closing','waiting'],
        'sample-completed' => ['Sample Decision','Waiting for Sample Decision','warning',99,'closing','waiting'],
        'completed' => ['Closed Project','Completed','success',100,'completed','completed'],
    ];
    public function act(Project $project, User $actor, string $action, array $values): array {
        return match ($action) {
            'qc_advance' => $this->qcAdvance($project, $values),
            'qc_revision' => $this->revision($project, $actor, $values, 'qc'),
            'sample_revision' => $this->revision($project, $actor, $values, 'sample-decision'),
            'fa_save' => $this->faSave($project, $actor, $values),
            'fa_reactivate' => $this->faReactivate($project),
            'sample_submit' => $this->sampleSubmit($project, $actor, $values),
            'sample_decision' => $this->sampleDecision($project, $values),
        };
    }
    private function error(string $key, string $text): never { throw ValidationException::withMessages([$key => [$text]]); }
    private function requireStage(Project $project, array $stages): void {
        if (! in_array($project->workflow->stage, $stages, true)) $this->error('stage', 'Action is not available at this stage.');
    }
    private function transition(Project $project, string $stage): array {
        [$process,$status,$tone,$progress,$currentStage,$currentStatus] = self::STAGES[$stage];
        $w = $project->workflow;
        $w->stage = $stage; $w->current_stage = $currentStage; $w->current_process = $process;
        $w->current_status = $currentStatus; $w->progress = $progress;
        $w->display_process = $process; $w->display_status = $status;
        $w->display_tone = $tone; $w->display_progress = $progress;
        return [$process, $status, "Moved to $process.", '', null];
    }
    private function validDate(?string $date): bool {
        return is_string($date) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) &&
            \DateTimeImmutable::createFromFormat('!Y-m-d', $date)?->format('Y-m-d') === $date;
    }
    private function validFaAsset(FileAsset $asset): bool {
        if (! in_array($asset->source_kind, ['fa','legacy-fa'], true) || $asset->storage_disk !== 'private' || ! str_starts_with($asset->storage_key, 'fa/')) return false;
        $disk = Storage::disk('private');
        if (! $disk->exists($asset->storage_key) || $disk->size($asset->storage_key) !== (int) $asset->size_bytes) return false;
        $stream = $disk->readStream($asset->storage_key);
        if (! is_resource($stream)) return false;
        try {
            $context = hash_init('sha256'); hash_update_stream($context, $stream);
            return hash_equals($asset->sha256, hash_final($context));
        } finally { fclose($stream); }
    }
    private function qcAdvance(Project $project, array $values): array {
        $this->requireStage($project, ['quality-control']);
        $pic = trim($values['pic'] ?? ''); $description = trim($values['description'] ?? '');
        if ($pic) $project->pic = $pic;
        if ($description) $project->description = $description;
        $w = $project->workflow;
        $w->fa_completed = false; $w->sample_submitted = false; $w->fa_update_only = false;
        $event = ['handoff_details_updated','updated','Task handoff details updated.', $description, 'quality-control', $project->pic, $project->deadline?->format('Y-m-d')];
        return [$event, $this->transition($project, 'fa-report')];
    }
    private function revision(Project $project, User $actor, array $values, string $source): array {
        $this->requireStage($project, [$source === 'qc' ? 'quality-control' : 'sample-completed']);
        $requested = $values['targets'] ?? null;
        if (is_string($requested)) $requested = [$requested];
        if (! is_array($requested) || ! $requested || count($requested) !== count(array_unique($requested))) $this->error('targets', 'Select valid revision destinations.');
        $available = $this->targets($project);
        if (array_diff($requested, array_keys($available))) $this->error('targets', 'Revision target does not belong to this project.');
        $group = (string) Str::uuid(); $presented = app(ProjectPresenter::class)->order($project);
        foreach ($requested as $target) {
            $snapshot = match ($target) {
                'tooling-progress' => collect($presented['toolingOrders'])->last(), 'rubber-order-setting' => collect($presented['rubberOrders'])->last(),
                'material-request','offset-material-request' => collect($presented['materialRequests'])->last(),
                'sample-progress' => collect($presented['sampleProgress'])->last(),
                'offset-prepress' => $presented['offsetPrepress'] ?? null,
                'offset-plate' => collect($presented['offsetToolingRecords'] ?? [])->firstWhere('id', $presented['offsetToolingId'] ?? null) ?? ($presented['offsetTooling'] ?? null),
                'offset-varnish' => [...($presented['offsetVarnish'] ?? []), 'specification' => [
                    'varnish' => $presented['mainData']['varnish'] ?? '', 'lamination' => $presented['mainData']['lamination'] ?? '',
                    'coatingSide' => $presented['mainData']['coatingSide'] ?? '',
                ]],
                'offset-press' => $presented['offsetPrinting'] ?? collect($presented['processHistory'])->reverse()->first(fn ($event) => $event['stage'] === 'offset-press' && $event['process'] === 'handoff_details_updated'),
                default => null,
            };
            DB::table('qc_revisions')->insert(['project_id' => $project->id, 'revision_group_id' => $group,
                'target_stage' => $target, 'label' => $available[$target], 'occurred_at' => now(),
                'actor_user_id' => $actor->id, 'actor_name' => $actor->name,
                'notes' => trim($values['notes'] ?? ''), 'previous_data_json' => json_encode($snapshot), 'source' => $source]);
            $this->reopen($project, $target, $actor);
        }
        $target = $requested[0]; $w = $project->workflow;
        $w->qc_revision_target = $target; $w->qc_revision_targets = json_encode($requested);
        [$process,,$tone,$progress] = match ($target) {
            'tooling-progress' => ['Order Tooling','', 'info',56], 'rubber-order-setting' => ['Order Rubber','','warning',70],
            'material-request' => ['Request Material / Create MI','','warning',74], 'sample-progress' => ['Sample Process','','info',85],
            'offset-prepress' => ['Prepress','','info',62], 'offset-material-request' => ['Offset Material / Create MI','','warning',68],
            'offset-plate' => ['Tooling / Plate','','info',75], 'offset-varnish' => ['Block / Spot Varnish','','warning',82],
            'offset-press' => ['Press / Printing','','info',88],
        };
        $w->stage = $target; $w->current_stage = $target === 'sample-progress' ? 'sample' : 'preparation';
        $w->current_process = $process; $w->current_status = 'in_progress'; $w->progress = $progress;
        $w->display_process = $process; $w->display_status = 'Revision'; $w->display_tone = 'warning'; $w->display_progress = $progress;
        return [[$source === 'qc' ? 'qc_revision' : 'sample_decision','revision',
            ($source === 'qc' ? 'QC' : 'Sample Decision').' requested revision at '.implode(', ', array_map(fn ($t) => $available[$t], $requested)).'.',
            trim($values['notes'] ?? ''), $source === 'qc' ? 'quality-control' : 'sample-completed', $project->pic]];
    }
    private function targets(Project $project): array {
        if ($project->workflow->preparation_type === 'offset') {
            if (! DB::table('offset_preparation_plans')->where('project_id', $project->id)->exists()) return [];
            $targets = ['offset-prepress' => 'Prepress'];
            $submitted = DB::table('offset_branch_submissions')->where('project_id', $project->id)->pluck('kind')->all();
            if (in_array('material', $submitted, true)) $targets['offset-material-request'] = 'Material / MI';
            if (in_array('tooling', $submitted, true)) $targets['offset-plate'] = 'Tooling / Plate';
            if (in_array('varnish', $submitted, true)) $targets['offset-varnish'] = 'Block / Spot Varnish';
            $targets['offset-press'] = 'Press / Printing';
            return $targets;
        }
        $targets = [];
        $selected = DB::table('project_preparation_selections')->where('project_id', $project->id)->pluck('kind')->all();
        if ($project->workflow->converting_route === 'by_production') {
            if (in_array('tooling', $selected, true) && DB::table('requirements')->where('project_id', $project->id)->where('kind', 'tooling')->exists()) $targets['tooling-progress'] = 'Order Tooling';
            if (in_array('rubber', $selected, true) && DB::table('requirements')->where('project_id', $project->id)->where('kind', 'rubber')->exists()) $targets['rubber-order-setting'] = 'Order Rubber';
        }
        if ($project->workflow->material_requested || DB::table('material_requests')->where('project_id', $project->id)->exists()) $targets['material-request'] = 'Material Request / MI';
        $targets['sample-progress'] = 'Sample Progress';
        return $targets;
    }
    private function reopen(Project $project, string $target, User $actor): void {
        $w = $project->workflow;
        if (in_array($target, ['tooling-progress','rubber-order-setting'], true)) {
            $kind = $target === 'tooling-progress' ? 'tooling' : 'rubber';
            $last = DB::table('requirements')->where('project_id', $project->id)->where('kind', $kind)->orderByDesc('sequence')->first();
            if (! $last) $this->error('targets', 'Selected requirement is missing.');
            $copy = (array) $last; unset($copy['id']); $copy['sequence']++; $copy['continued'] = false;
            $copy['created_at'] = now(); $copy['updated_at'] = now(); DB::table('requirements')->insert($copy);
            $w->{$kind.'_ready'} = false; $w->{$kind.'_forwarded'} = false;
        }
        if ($target === 'material-request') $w->material_ready = false;
        $step = match ($target) { 'offset-prepress' => 'prepress', 'offset-material-request' => 'material', 'offset-plate' => 'tooling', default => null };
        if ($step) {
            $previous = DB::table('offset_preparation_progress')->where('project_id', $project->id)->where('step', $step)->first();
            DB::table('offset_preparation_progress')->updateOrInsert(['project_id' => $project->id, 'step' => $step], [
                'revision' => ($previous->revision ?? 0) + 1, 'completed_at' => null,
                'completed_by_user_id' => null, 'completed_by_name' => null, 'fingerprint' => null]);
        }
        if ($target === 'offset-varnish') DB::table('offset_varnish')->where('project_id', $project->id)->update([
            'revision' => DB::raw('revision + 1'), 'completed_at' => null, 'completed_by_user_id' => null,
            'completed_by_name' => null, 'fingerprint' => null, 'updated_at' => now(),
            'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name]);
        if ($target === 'offset-press') DB::table('offset_printing')->where('project_id', $project->id)->update([
            'printing_status' => 'Waiting', 'glue_status' => 'Waiting', 'finishing_status' => 'Waiting',
            'diecut_status' => 'Waiting', 'notes' => '', 'recorded_at' => now(),
            'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name]);
    }

    private function faSave(Project $project, User $actor, array $values): array {
        $w = $project->workflow;
        $updateOnly = $w->stage === 'completed' && $w->current_status === 'completed' && $w->fa_update_only;
        if (! $updateOnly) $this->requireStage($project, ['fa-report']);
        if (! $updateOnly && $w->fa_completed) $this->error('stage', 'FA Report is already complete.');
        $report = $values['report'] ?? null;
        $files = $values['files'] ?? null;
        $attachmentOperation = $values['attachmentOperation'] ?? null;
        if ($attachmentOperation !== null && $attachmentOperation !== 'replace_all') $this->error('attachmentOperation', 'Invalid FA attachment action.');
        if (! is_array($report) || ! is_array($files) || ! $files) $this->error('files', 'Add at least one FA Report file.');
        foreach (['iibPartCode' => 128,'numberFa' => 128,'pic' => 160,'picCustomer' => 160,'notes' => 10000] as $key => $max) {
            if (! is_string($report[$key] ?? null) || mb_strlen($report[$key]) > $max) $this->error($key, 'Invalid FA Report value.');
            $report[$key] = trim($report[$key]);
        }
        if ($report['numberFa'] === '' || $report['pic'] === '') $this->error('report', 'Number FA and PIC are required.');
        if (($report['submissionStatus'] ?? null) !== 'Submitted' || ! in_array($report['returnStatus'] ?? null, ['Pending','Returned','Not return'], true)) $this->error('report', 'Invalid FA Report status.');
        if ($updateOnly && $report['returnStatus'] !== 'Returned') $this->error('returnStatus', 'Reactivated FA Report must be Returned.');
        if (! $this->validDate($report['submissionDate'] ?? null)) $this->error('submissionDate', 'Invalid submission date.');
        $returnDate = $report['returnStatus'] === 'Returned' ? ($report['returnDate'] ?? null) : null;
        if ($report['returnStatus'] === 'Returned' && ! $this->validDate($returnDate)) $this->error('returnDate', 'Invalid return date.');
        $assetIds = []; $names = []; $legacyIds = []; $newFiles = [];
        foreach ($files as $file) {
            if (! is_array($file) || ! is_string($file['assetId'] ?? null) || ! is_string($file['id'] ?? null) || $file['id'] === '') $this->error('files', 'Invalid file reference.');
            $asset = FileAsset::whereKey($file['assetId'])->whereIn('source_kind', ['fa','legacy-fa'])->first();
            if (! $asset || $asset->size_bytes > 10485760 || ! $this->validFaAsset($asset)) $this->error('files', 'Invalid FA Report file.');
            $linked = DB::table('fa_report_files')->join('fa_report_versions', 'fa_report_versions.id', '=', 'fa_report_files.fa_report_version_id')
                ->where('fa_report_versions.project_id', $project->id)->where('fa_report_files.file_asset_id', $asset->id)->exists();
            if (! $linked && ! in_array($asset->id, $values['_newAssetIds'] ?? [], true)) $this->error('files', 'File is not available for this project.');
            if (isset($assetIds[$asset->id]) || isset($names[$asset->original_name]) || isset($legacyIds[$file['id']])) $this->error('files', 'Duplicate file name or identifier.');
            $assetIds[$asset->id] = true; $names[$asset->original_name] = true; $legacyIds[$file['id']] = true;
            $newFiles[$file['id']] = ['id' => $file['id'], 'assetId' => $asset->id, 'name' => $asset->original_name, 'sha256' => $asset->sha256];
        }
        $snapshot = [
            'schemaVersion' => 1, 'iibPartCode' => $report['iibPartCode'], 'numberFa' => $report['numberFa'],
            'submissionDate' => $report['submissionDate'], 'submissionStatus' => 'Submitted', 'pic' => $report['pic'],
            'returnStatus' => $report['returnStatus'], 'returnDate' => $returnDate,
            'picCustomer' => $report['picCustomer'], 'notes' => $report['notes'],
        ];
        $current = DB::table('fa_reports')->where('project_id', $project->id)->first();
        $oldFiles = [];
        if ($current) {
            $oldRows = DB::table('fa_report_files as f')->join('fa_report_versions as v', 'v.id', '=', 'f.fa_report_version_id')
                ->join('file_assets as a', 'a.id', '=', 'f.file_asset_id')
                ->where('v.project_id', $project->id)->where('v.revision_no', $current->current_revision)
                ->get(['f.legacy_attachment_id', 'a.id as asset_id', 'a.original_name', 'a.sha256']);
            foreach ($oldRows as $row) {
                $id = $row->legacy_attachment_id ?: $row->asset_id;
                $oldFiles[$id] = ['id' => $id, 'assetId' => $row->asset_id, 'name' => $row->original_name, 'sha256' => $row->sha256];
            }
        }
        if ($current && ! $updateOnly && $report['returnStatus'] === 'Pending') {
            $last = DB::table('fa_report_versions')->where('project_id', $project->id)->where('revision_no', $current->current_revision)->first();
            $oldIds = $last ? DB::table('fa_report_files')->where('fa_report_version_id', $last->id)->orderBy('position')->pluck('file_asset_id')->all() : [];
            if ($last && json_decode($last->snapshot_json, true) === $snapshot && $oldIds === array_keys($assetIds)) return [];
        }
        $revision = ($current->current_revision ?? 0) + 1;
        DB::table('fa_reports')->updateOrInsert(['project_id' => $project->id], [
            'iib_part_code' => $report['iibPartCode'], 'number_fa' => $report['numberFa'], 'submission_date' => $report['submissionDate'],
            'submission_status' => 'Submitted', 'pic' => $report['pic'], 'return_status' => $report['returnStatus'],
            'return_date' => $returnDate, 'pic_customer' => $report['picCustomer'], 'notes' => $report['notes'],
            'current_revision' => $revision, 'recorded_at' => now(), 'updated_at' => now(),
            'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name,
        ]);
        $versionId = DB::table('fa_report_versions')->insertGetId([
            'project_id' => $project->id, 'revision_no' => $revision, 'snapshot_json' => json_encode($snapshot),
            'legacy_file_batch_id' => null, 'saved_at' => now(), 'saved_by_user_id' => $actor->id, 'saved_by_name' => $actor->name,
        ]);
        foreach ($files as $position => $file) DB::table('fa_report_files')->insert([
            'fa_report_version_id' => $versionId, 'file_asset_id' => $file['assetId'],
            'legacy_attachment_id' => $file['id'], 'position' => $position,
        ]);
        $w->fa_completed = $report['returnStatus'] !== 'Pending'; $w->fa_update_only = false;
        $events = [['fa_report_updated', $report['returnStatus'], $updateOnly ? 'Archived FA Report updated.' : 'FA Report saved.', $report['notes'], 'fa-report', $report['pic']]];
        array_push($events, ...$this->faAttachmentEvents($oldFiles, $newFiles, $revision, $attachmentOperation));
        if (! $updateOnly && $w->fa_completed && $w->sample_submitted) $events[] = $this->transition($project, 'sample-completed');
        return $events;
    }

    private function faAttachmentEvents(array $oldFiles, array $newFiles, int $revision, ?string $operation): array {
        $describe = fn (array $file) => $file['name'].' [attachment '.$file['id'].', asset '.$file['assetId'].', SHA-256 '.$file['sha256'].']';
        $event = fn (string $process, string $status, string $summary, string $detail) =>
            [$process, $status, $summary, $detail.'; FA version '.$revision, 'fa-report'];
        if (! $oldFiles) return [$event('fa_files_uploaded', 'uploaded', 'FA Report Files Uploaded',
            implode('; ', array_map($describe, array_values($newFiles))))];
        $changed = count($oldFiles) !== count($newFiles);
        foreach ($newFiles as $id => $file) {
            if (! isset($oldFiles[$id]) || $oldFiles[$id]['assetId'] !== $file['assetId']) $changed = true;
        }
        if (! $changed) return [];
        if ($operation === 'replace_all') return [$event('fa_files_replaced', 'replaced', 'FA Report Files Replaced',
            'Previous: '.implode('; ', array_map($describe, array_values($oldFiles))).'; Current: '.implode('; ', array_map($describe, array_values($newFiles))))];
        $events = [];
        foreach ($oldFiles as $id => $file) {
            if (! isset($newFiles[$id])) $events[] = $event('fa_file_removed', 'removed', 'FA Report File Removed: '.$file['name'], $describe($file));
        }
        foreach ($newFiles as $id => $file) {
            if (! isset($oldFiles[$id])) $events[] = $event('fa_file_added', 'added', 'FA Report File Added: '.$file['name'], $describe($file));
            elseif ($oldFiles[$id]['assetId'] !== $file['assetId']) $events[] = $event('fa_file_replaced', 'replaced', 'FA Report File Replaced: '.$oldFiles[$id]['name'].' → '.$file['name'],
                'Previous: '.$describe($oldFiles[$id]).'; Current: '.$describe($file));
        }
        return $events;
    }

    private function faReactivate(Project $project): array {
        $w = $project->workflow;
        $report = DB::table('fa_reports')->where('project_id', $project->id)->first();
        if ($w->stage !== 'completed' || $w->current_status !== 'completed' || $w->fa_update_only || $report?->return_status !== 'Not return') $this->error('stage', 'This FA Report is not eligible for reactivation.');
        $w->fa_update_only = true;
        return [['fa_report_reactivated', 'updated', 'FA Report reopened for document update.', '', 'fa-report']];
    }

    private function sampleSubmit(Project $project, User $actor, array $values): array {
        $this->requireStage($project, ['fa-report']);
        $w = $project->workflow;
        if ($w->sample_submitted) $this->error('stage', 'Sample was already submitted.');
        $date = $values['submittedDate'] ?? null;
        if (! $this->validDate($date)) $this->error('submittedDate', 'Invalid submission date.');
        $currentFiles = DB::table('fa_report_files')->join('fa_report_versions', 'fa_report_versions.id', '=', 'fa_report_files.fa_report_version_id')
            ->join('fa_reports', 'fa_reports.project_id', '=', 'fa_report_versions.project_id')
            ->where('fa_reports.project_id', $project->id)->whereColumn('fa_report_versions.revision_no', 'fa_reports.current_revision')
            ->pluck('fa_report_files.file_asset_id')->all();
        if ($w->fa_completed && (! $currentFiles || collect($currentFiles)->contains(fn ($id) => ! ($asset = FileAsset::find($id)) || ! $this->validFaAsset($asset))))
            $this->error('files', 'A valid completed FA Report is required.');
        DB::table('sample_submissions')->insert(['project_id' => $project->id, 'submitted_date' => $date,
            'recorded_at' => now(), 'actor_user_id' => $actor->id, 'actor_name' => $actor->name]);
        $w->sample_submitted = true;
        $events = [['sample_submitted', 'submitted', 'Sample submitted on '.$date.'.', 'Submission date: '.$date, 'submit-sample']];
        if ($w->fa_completed) $events[] = $this->transition($project, 'sample-completed');
        return $events;
    }

    private function sampleDecision(Project $project, array $values): array {
        $this->requireStage($project, ['sample-completed']);
        $decision = $values['decision'] ?? null;
        if (! in_array($decision, ['approve','cancel'], true)) $this->error('decision', 'Invalid sample decision.');
        $pic = trim($values['pic'] ?? ''); $notes = trim($values['notes'] ?? '');
        if (mb_strlen($pic) > 160 || mb_strlen($notes) > 10000) $this->error('decision', 'Invalid decision details.');
        $project->pic = $pic;
        $events = [['sample_decision', $decision, 'Sample decision: '.$decision, $notes, null, $pic]];
        if ($decision === 'cancel') {
            $w = $project->workflow;
            $w->stage = 'completed'; $w->current_stage = 'completed'; $w->current_process = 'project_cancelled';
            $w->current_status = 'cancelled'; $w->display_process = 'Cancelled Project'; $w->display_status = 'Cancelled';
            $w->display_tone = 'danger';
        } else $events[] = $this->transition($project, 'completed');
        return $events;
    }
}
