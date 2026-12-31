<?php
namespace App\Services;
use App\Models\Issue;

class IssuePresenter {
    public function issue(Issue $issue): array {
        $issue->loadMissing('history');
        return [
            'id' => $issue->id, 'incomingDesignId' => $issue->project_id,
            'projectCode' => $issue->project_code, 'source' => $issue->source,
            'partCode' => $issue->part_code, 'productDescription' => $issue->product_description,
            'dateFound' => $issue->date_found, 'errorDescription' => $issue->error_description,
            'category' => $issue->category, 'preparedBy' => $issue->prepared_by,
            'foundBy' => $issue->found_by, 'action' => $issue->action_text,
            'targetDate' => $issue->target_date ?? '', 'status' => $issue->status,
            'dateClosed' => $issue->date_closed ?? '', 'remark' => $issue->remark ?? '',
            'updatedAt' => $issue->updated_at?->utc()->format('Y-m-d\TH:i:s.v\Z'),
            'history' => $issue->history->map(fn ($event) => ['date' => $event->occurred_at?->toIso8601String(), 'user' => $event->actor_name, 'summary' => $event->summary])->all(),
        ];
    }
}
