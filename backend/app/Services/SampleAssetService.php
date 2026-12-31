<?php
namespace App\Services;

use App\Models\FileAsset;
use App\Models\Project;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class SampleAssetService {
    public function attach(Project $project, FileAsset $asset, User $actor, AuditWriter $audit, bool $decisionAction = false): Project {
        if ($asset->source_kind !== 'sample') throw ValidationException::withMessages(['sampleFile' => ['Invalid sample file.']]);
        if ($project->active_sample_file_id) throw ValidationException::withMessages(['sampleFile' => ['This project already has a sample file.']]);
        $eligible = $decisionAction
            ? $project->workflow->stage === 'sample-completed'
            : ($project->workflow->stage === 'completed' || in_array($project->workflow->current_status, ['completed','cancelled'], true))
                && $project->history()->where('process', 'sample_decision')->exists();
        if (! $eligible) throw ValidationException::withMessages(['stage' => ['Sample file is not available at this stage.']]);
        $event = $project->history()->create([
            'process' => 'sample_attachment_uploaded', 'stage' => $project->workflow->stage, 'status' => 'uploaded',
            'occurred_at' => now(), 'actor_user_id' => $actor->id, 'actor_name' => $actor->name,
            'change_summary' => 'Sample file uploaded.', 'remark' => $asset->original_name,
        ]);
        $id = DB::table('sample_files')->insertGetId([
            'project_id' => $project->id, 'file_asset_id' => $asset->id,
            'uploaded_at' => now(), 'uploaded_by_user_id' => $actor->id, 'uploaded_by_name' => $actor->name,
            'process_history_id' => $event->id,
        ]);
        $project->active_sample_file_id = $id;
        if (! $decisionAction) $project->lock_version++;
        $project->save();
        $audit->write($actor, 'project', $project->id, 'sample_attachment_uploaded', ['asset_id' => $asset->id], $project->id);
        return $project->load(['workflow','mainData','history']);
    }
}
