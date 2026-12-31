<?php
namespace App\Services;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use App\Models\User;
class AuditWriter {
    public function write(User $actor, string $entity, string $id, string $action, array $details = [], ?string $projectId = null): void {
        DB::table('audit_events')->insert([
            'project_id' => $projectId,
            'entity_type' => $entity, 'entity_id' => $id, 'action' => $action,
            'actor_user_id' => $actor->id, 'actor_name' => $actor->name,
            'occurred_at' => now(), 'request_correlation_id' => (string) Str::uuid(),
            'detail_json' => json_encode($details),
        ]);
    }
}
