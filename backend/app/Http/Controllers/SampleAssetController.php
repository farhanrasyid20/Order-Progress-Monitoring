<?php
namespace App\Http\Controllers;

use App\Models\FileAsset;
use App\Models\Project;
use App\Services\AuditWriter;
use App\Services\DrawingAssetService;
use App\Services\ProjectPresenter;
use App\Services\SampleAssetService;
use App\Support\ApiResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;

class SampleAssetController extends Controller {
    public function upload(Request $request, Project $project, DrawingAssetService $files, SampleAssetService $samples, AuditWriter $audit, ProjectPresenter $presenter) {
        Gate::authorize('sample.upload');
        $data = $request->validate(['sampleFile' => 'required|file|max:1024', 'lockVersion' => 'required|integer|min:0']);
        $newPath = null;
        try {
            $updated = DB::transaction(function () use ($project, $request, $data, $files, $samples, $audit, &$newPath) {
                $locked = Project::with(['workflow','history'])->lockForUpdate()->findOrFail($project->id);
                if ($locked->lock_version !== (int) $data['lockVersion']) abort(409, 'Project changed. Reload and try again.');
                $asset = $files->store($data['sampleFile'], $request->user(), 'sample');
                $newPath = $asset->storage_key;
                return $samples->attach($locked, $asset, $request->user(), $audit);
            });
        } catch (\Throwable $error) {
            if ($newPath) Storage::disk('private')->delete($newPath);
            throw $error;
        }
        return ApiResponse::success(['project' => $presenter->order($updated)]);
    }
    public function download(Project $project) {
        Gate::authorize('projects.read');
        $row = $project->active_sample_file_id ? DB::table('sample_files')->where('id', $project->active_sample_file_id)
            ->where('project_id', $project->id)->first() : null;
        return $this->serve($row?->file_asset_id);
    }
    public function historical(Project $project, int $sampleId) {
        Gate::authorize('projects.read');
        $row = DB::table('sample_files')->where('id', $sampleId)->where('project_id', $project->id)->first();
        return $this->serve($row?->file_asset_id);
    }
    private function serve(?string $assetId) {
        $asset = $assetId ? FileAsset::whereKey($assetId)->where('source_kind', 'sample')->first() : null;
        if (! $asset || $asset->storage_disk !== 'private' || ! str_starts_with($asset->storage_key, 'sample/') || ! Storage::disk('private')->exists($asset->storage_key)) abort(404);
        $preview = request()->boolean('preview') && in_array($asset->mime_type, ['application/pdf','image/png','image/jpeg','image/webp','image/gif','image/bmp'], true);
        return Storage::disk('private')->response($asset->storage_key, $asset->original_name, [
            'Content-Type' => $preview ? $asset->mime_type : 'application/octet-stream',
            'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store',
        ], $preview ? 'inline' : 'attachment');
    }
}
