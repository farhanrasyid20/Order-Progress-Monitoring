<?php

namespace App\Services;

use App\Models\FileAsset;
use App\Models\Project;
use Illuminate\Support\Facades\Storage;

final class DrawingAvailability {
    public function hasActiveFile(Project $project): bool {
        $id = $project->workflow?->drawing_asset_id;
        if (! $id) return false;
        $asset = FileAsset::whereKey($id)->where('source_kind', 'drawing')->where('storage_disk', 'private')->first();
        if (! $asset || ! str_starts_with($asset->storage_key, 'drawings/') || ! $asset->sha256) return false;
        $disk = Storage::disk('private');
        return $disk->exists($asset->storage_key) && $disk->size($asset->storage_key) === (int) $asset->size_bytes;
    }
}
