<?php
namespace App\Services;

use App\Models\FileAsset;
use App\Models\Project;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class DrawingAssetService {
    public function attach(Project $project, FileAsset $asset, User $actor, AuditWriter $audit, bool $combinedAction = false): Project {
        $workflow = $project->workflow;
        $previous = $workflow->drawing_asset_id;
        $workflow->drawing_asset_id = $asset->id;
        $workflow->drawing_link = null;
        $workflow->drawing_network_path = null;
        $workflow->drawing_file_name = $asset->original_name;
        $workflow->drawing_status = 'drawing_available';
        $transitionEvents = app(ProjectActionService::class)->resumeAfterDrawing($project);
        $workflow->updated_at = now();
        $workflow->save();
        if (! $combinedAction) $project->lock_version++;
        $project->save();
        $project->history()->create([
            'process' => 'drawing_uploaded', 'status' => 'drawing_available',
            'stage' => $workflow->stage, 'drawing_asset_id' => $asset->id,
            'occurred_at' => now(), 'actor_user_id' => $actor->id, 'actor_name' => $actor->name,
            'change_summary' => $previous ? 'Drawing file replaced.' : 'Drawing file uploaded.',
            'remark' => $asset->original_name,
        ]);
        $audit->write($actor, 'project', $project->id, $previous ? 'drawing_replaced' : 'drawing_uploaded', [
            'asset_id' => $asset->id, 'previous_asset_id' => $previous,
        ], $project->id);
        foreach ($transitionEvents as $event) $project->history()->create([
            'process' => $event[0], 'status' => $event[1], 'stage' => $event[4],
            'occurred_at' => now(), 'actor_user_id' => $actor->id, 'actor_name' => $actor->name,
            'change_summary' => $event[2], 'remark' => $event[3],
        ]);
        if ($transitionEvents) $audit->write($actor, 'project', $project->id, 'drawing_gate_released', [
            'stage' => $workflow->stage, 'lock_version' => $project->lock_version,
        ], $project->id);
        return $project->load(['workflow','mainData','history']);
    }

    public function store(UploadedFile $file, User $actor, string $kind = 'drawing'): FileAsset {
        if (! in_array($kind, ['drawing','fa','sample'], true)) throw new \InvalidArgumentException('Unsupported asset kind.');
        $size = $file->getSize();
        $max = $kind === 'drawing' ? (int) env('DRAWING_MAX_BYTES', 104857600) : ($kind === 'fa' ? 10485760 : 1048576);
        if (! $file->isValid() || ! is_int($size) || $size < ($kind === 'drawing' ? 1 : 0) || $size > $max) throw ValidationException::withMessages(['file' => ['File is invalid or exceeds the configured size limit.']]);
        $name = trim(str_replace(['\\', '/'], '', preg_replace('/[\x00-\x1F\x7F]/', '', $file->getClientOriginalName())));
        if ($name === '' || strlen($name) > 255) throw ValidationException::withMessages(['designFile' => ['Drawing file name is invalid.']]);
        $path = $file->getRealPath();
        if (! $path || ! is_file($path)) throw ValidationException::withMessages(['designFile' => ['Drawing upload is unavailable.']]);
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($path) ?: 'application/octet-stream';
        if ($kind !== 'drawing') {
            $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
            $allowed = ['pdf','png','jpg','jpeg','webp','gif','bmp','tif','tiff','txt','csv','doc','docx','xls','xlsx','ppt','pptx','zip','7z','rar','dwg','dxf','ai','psd','eps'];
            $blockedMime = ['application/x-msdownload','application/x-dosexec','application/x-executable','application/x-elf','application/x-php','text/x-php'];
            if (! in_array($extension, $allowed, true) || in_array($mime, $blockedMime, true))
                throw ValidationException::withMessages(['file' => ['This attachment type is not allowed.']]);
            $expected = match ($extension) {
                'pdf' => ['application/pdf','application/octet-stream'],
                'png' => ['image/png'],
                'jpg','jpeg' => ['image/jpeg'],
                'webp' => ['image/webp'],
                'gif' => ['image/gif'],
                default => null,
            };
            if ($expected && ! in_array($mime, $expected, true))
                throw ValidationException::withMessages(['file' => ['File content does not match its type.']]);
        }
        $hash = hash_file('sha256', $path);
        if (! $hash) throw new \RuntimeException('Cannot hash drawing upload.');
        $id = (string) Str::uuid();
        $staging = '.staging/'.$id;
        $final = ($kind === 'drawing' ? 'drawings' : $kind).'/'.$id;
        $disk = Storage::disk('private');
        $stream = fopen($path, 'rb');
        try {
            if (! $stream || ! $disk->put($staging, $stream)) throw new \RuntimeException('Cannot stage drawing upload.');
        } finally { if (is_resource($stream)) fclose($stream); }
        try {
            if ($disk->size($staging) !== $size || $this->hashStored($staging) !== $hash) throw new \RuntimeException('Staged upload failed verification.');
            if (! $disk->move($staging, $final)) throw new \RuntimeException('Cannot finalize upload.');
            if ($disk->size($final) !== $size || $this->hashStored($final) !== $hash) throw new \RuntimeException('Final upload failed verification.');
            return FileAsset::create([
                'id' => $id, 'storage_disk' => 'private', 'storage_key' => $final,
                'original_name' => $name, 'size_bytes' => $size, 'mime_type' => $mime,
                'sha256' => $hash, 'uploaded_at' => now(),
                'uploaded_by_user_id' => $actor->id, 'uploaded_by_name' => $actor->name,
                'source_kind' => $kind,
            ]);
        } catch (\Throwable $error) {
            if ($disk->exists($final)) $disk->delete($final);
            throw $error;
        } finally { if ($disk->exists($staging)) $disk->delete($staging); }
    }

    private function hashStored(string $key): string {
        $stream = Storage::disk('private')->readStream($key);
        if (! is_resource($stream)) throw new \RuntimeException('Cannot read drawing for verification.');
        try {
            $context = hash_init('sha256');
            hash_update_stream($context, $stream);
            return hash_final($context);
        } finally { fclose($stream); }
    }
}
