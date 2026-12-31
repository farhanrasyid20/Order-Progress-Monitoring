<?php
namespace App\Services;

use App\Models\Issue;
use App\Models\Project;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class IssueService {
    public function save(array $values, User $actor, AuditWriter $audit, ?Issue $existing = null): Issue {
        return DB::transaction(function () use ($values, $actor, $audit, $existing) {
            if ($existing) $existing = Issue::lockForUpdate()->findOrFail($existing->id);
            $projectId = $values['incomingDesignId'] ?? null;
            $project = $projectId ? Project::with('workflow')->find($projectId) : null;
            $keepsExisting = $existing && $existing->project_id === $projectId;
            if ((! $existing && ! $project) || ($projectId && ! $project) || ($project && ($project->workflow->stage === 'completed' || $project->workflow->current_status === 'cancelled') && ! $keepsExisting)) throw ValidationException::withMessages(['incomingDesignId' => ['Select an active Incoming Design project.']]);
            foreach (['dateFound','errorDescription','preparedBy','foundBy','action'] as $key) if (! trim($values[$key] ?? '')) throw ValidationException::withMessages([$key => ['This field is required.']]);
            $status = $values['status'] ?? 'Open';
            if (! in_array($status, ['Open','Closed'], true)) throw ValidationException::withMessages(['status' => ['Invalid status.']]);
            $data = [
                'project_id' => $project?->id, 'project_code' => $project?->project_no ?? ($existing?->project_code ?? ($values['projectCode'] ?? '')),
                'source' => $project?->customer ?? ($values['source'] ?? ''),
                'part_code' => $project?->mainData?->part_no ?? ($values['partCode'] ?? ''),
                'product_description' => $project?->product ?? ($values['productDescription'] ?? ''),
                'date_found' => $values['dateFound'], 'error_description' => trim($values['errorDescription']),
                'category' => $values['category'] ?? '', 'prepared_by' => trim($values['preparedBy']),
                'found_by' => trim($values['foundBy']), 'action_text' => trim($values['action']),
                'target_date' => ($values['targetDate'] ?? '') ?: null, 'status' => $status,
                'date_closed' => $status === 'Closed' ? (($values['dateClosed'] ?? '') ?: null) : null,
                'remark' => $values['remark'] ?? '',
            ];
            if ($existing) {
                if (($values['expectedUpdatedAt'] ?? '') !== $existing->updated_at?->utc()->format('Y-m-d\TH:i:s.v\Z')) abort(409, 'Issue changed. Reload and try again.');
                $previous = $existing->status;
                $existing->update($data);
                $issue = $existing;
                $summary = "Issue updated. Status: $previous to $status.";
                $action = 'updated';
            } else {
                $issue = Issue::create($data);
                $summary = 'Issue created.';
                $action = 'created';
            }
            $issue->history()->create(['occurred_at' => now(), 'actor_user_id' => $actor->id, 'actor_name' => $actor->name, 'summary' => $summary]);
            $audit->write($actor, 'issue', (string) $issue->id, $action, ['status' => $status], $project?->id);
            return $issue->load('history');
        });
    }
}
