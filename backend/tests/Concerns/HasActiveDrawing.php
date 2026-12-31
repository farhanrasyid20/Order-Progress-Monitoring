<?php

namespace Tests\Concerns;

use App\Models\FileAsset;
use App\Models\Project;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

trait HasActiveDrawing {
    private function giveActiveDrawing(Project $project): Project {
        Storage::disk('private')->put('drawings/test-'.$project->id, 'test drawing');
        $asset = FileAsset::create([
            'id' => (string) Str::uuid(), 'storage_disk' => 'private', 'storage_key' => 'drawings/test-'.$project->id,
            'original_name' => 'drawing.pdf', 'size_bytes' => 12, 'mime_type' => 'application/pdf',
            'sha256' => hash('sha256', 'test drawing'), 'source_kind' => 'drawing', 'uploaded_at' => now(),
            'uploaded_by_name' => 'Test',
        ]);
        $project->workflow->drawing_asset_id = $asset->id;
        $project->workflow->save();
        return $project->fresh(['workflow','mainData']);
    }
}
