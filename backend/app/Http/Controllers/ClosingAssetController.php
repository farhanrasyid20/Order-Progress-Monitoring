<?php
namespace App\Http\Controllers;

use App\Models\FileAsset;
use App\Models\Project;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use App\Support\ApiResponse;

class ClosingAssetController extends Controller {
    public function versions(Project $project) {
        Gate::authorize('projects.read');
        $versions = DB::table('fa_report_versions')->where('project_id', $project->id)->orderBy('revision_no')->get()->map(function ($version) {
            $files = DB::table('fa_report_files as f')->join('file_assets as a', 'a.id', '=', 'f.file_asset_id')
                ->where('f.fa_report_version_id', $version->id)->orderBy('f.position')
                ->get(['f.legacy_attachment_id','a.id','a.original_name','a.size_bytes','a.mime_type','a.sha256'])
                ->map(fn ($file) => ['id' => $file->legacy_attachment_id ?: $file->id, 'assetId' => $file->id,
                    'name' => $file->original_name, 'size' => (int) $file->size_bytes, 'mimeType' => $file->mime_type, 'sha256' => $file->sha256])->all();
            return ['revision' => $version->revision_no, 'report' => json_decode($version->snapshot_json, true),
                'files' => $files, 'savedAt' => $version->saved_at, 'savedBy' => $version->saved_by_name];
        })->all();
        return ApiResponse::success(['versions' => $versions]);
    }
    public function fa(Project $project, string $assetId) {
        Gate::authorize('projects.read');
        if (! DB::table('fa_report_files as f')->join('fa_report_versions as v', 'v.id', '=', 'f.fa_report_version_id')
            ->where('v.project_id', $project->id)->where('f.file_asset_id', $assetId)->exists()) abort(404);
        $asset = FileAsset::whereKey($assetId)->whereIn('source_kind', ['fa','legacy-fa'])->firstOrFail();
        if ($asset->storage_disk !== 'private' || ! str_starts_with($asset->storage_key, 'fa/') || ! Storage::disk('private')->exists($asset->storage_key)) abort(404);
        $preview = request()->boolean('preview') && in_array($asset->mime_type, ['application/pdf','image/png','image/jpeg','image/webp','image/gif','image/bmp'], true);
        return Storage::disk('private')->response($asset->storage_key, $asset->original_name, [
            'Content-Type' => $preview ? $asset->mime_type : 'application/octet-stream', 'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ], $preview ? 'inline' : 'attachment');
    }
}
