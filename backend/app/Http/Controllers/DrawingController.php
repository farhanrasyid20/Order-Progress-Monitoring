<?php
namespace App\Http\Controllers;

use App\Models\FileAsset;
use App\Models\Project;
use App\Services\AuditWriter;
use App\Services\DrawingAssetService;
use App\Services\ProjectPresenter;
use App\Support\ApiResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class DrawingController extends Controller {
    public function upload(Request $request, Project $project, DrawingAssetService $files, AuditWriter $audit, ProjectPresenter $presenter) {
        Gate::authorize('drawing.update');
        $data = $request->validate(['designFile' => 'required|file', 'lockVersion' => 'required|integer|min:0']);
        $newPath = null;
        try {
            $updated = DB::transaction(function () use ($project, $data, $request, $files, $audit, &$newPath) {
                $locked = Project::with('workflow')->lockForUpdate()->findOrFail($project->id);
                if ($locked->lock_version !== (int) $data['lockVersion']) abort(409, 'Project changed. Reload and try again.');
                if ($locked->workflow->stage === 'quality-control') throw ValidationException::withMessages(['project' => ['Drawing upload is unavailable during QC.']]);
                if ($locked->workflow->stage === 'completed' || $locked->workflow->current_status === 'cancelled') throw ValidationException::withMessages(['project' => ['Project is closed.']]);
                $asset = $files->store($data['designFile'], $request->user());
                $newPath = $asset->storage_key;
                return $files->attach($locked, $asset, $request->user(), $audit);
            });
        } catch (\Throwable $error) {
            if ($newPath) Storage::disk('private')->delete($newPath);
            throw $error;
        }
        return ApiResponse::success(['project' => $presenter->order($updated)]);
    }

    public function download(Project $project) {
        Gate::authorize('projects.read');
        $assetId = $project->workflow?->drawing_asset_id;
        return $this->serve($assetId);
    }

    public function downloadHistorical(Project $project, string $assetId) {
        Gate::authorize('projects.read');
        if (! $project->history()->where('drawing_asset_id', $assetId)->exists()) abort(404);
        return $this->serve($assetId);
    }

    public function versions(Project $project) {
        Gate::authorize('projects.read');
        $files = DB::table('process_history as h')->join('file_assets as a', 'a.id', '=', 'h.drawing_asset_id')
            ->where('h.project_id', $project->id)->where('a.source_kind', 'drawing')->orderBy('h.id')
            ->get(['a.id','a.original_name','a.size_bytes','a.mime_type','a.sha256','h.occurred_at','h.actor_name'])
            ->unique('id')->values()->map(fn ($row) => [
                'assetId' => $row->id, 'name' => $row->original_name, 'size' => (int) $row->size_bytes,
                'mimeType' => $row->mime_type, 'sha256' => $row->sha256, 'uploadedAt' => $row->occurred_at,
                'uploadedBy' => $row->actor_name, 'active' => $project->workflow?->drawing_asset_id === $row->id,
            ])->all();
        return ApiResponse::success(['versions' => $files]);
    }

    private function serve(?string $assetId) {
        $asset = $assetId ? FileAsset::where('id', $assetId)->where('source_kind', 'drawing')->first() : null;
        if (! $asset || $asset->storage_disk !== 'private' || ! str_starts_with($asset->storage_key, 'drawings/') || ! Storage::disk('private')->exists($asset->storage_key)) abort(404);
        $preview = request()->boolean('preview') && in_array($asset->mime_type, ['application/pdf','image/png','image/jpeg','image/webp','image/gif','image/bmp'], true);
        return Storage::disk('private')->response($asset->storage_key, $asset->original_name, [
            'Content-Type' => $preview ? $asset->mime_type : 'application/octet-stream',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ], $preview ? 'inline' : 'attachment');
    }
}
