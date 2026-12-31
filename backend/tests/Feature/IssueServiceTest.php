<?php
namespace Tests\Feature;

use App\Models\User;
use App\Services\AuditWriter;
use App\Services\IssueService;
use App\Services\ProjectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class IssueServiceTest extends TestCase {
    use RefreshDatabase;
    public function test_issue_history_and_project_snapshot_are_retained(): void {
        $actor = User::create(['id' => 'issue-admin', 'name' => 'Admin', 'email' => 'issue-admin@example.test', 'role' => 'Superadmin', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'pic' => 'A', 'projectDate' => '2026-12-27', 'deadline' => '', 'drawingLink' => '', 'mainData' => ['custName' => 'Customer', 'partNo' => 'P-1', 'component' => 'Box']], $actor);
        $values = ['incomingDesignId' => $project->id, 'dateFound' => '2026-12-27', 'errorDescription' => 'Mismatch', 'preparedBy' => 'A', 'foundBy' => 'B', 'action' => 'Correct', 'status' => 'Open'];
        $service = app(IssueService::class); $audit = app(AuditWriter::class);
        $issue = $service->save($values, $actor, $audit);
        $this->assertSame($project->project_no, $issue->project_code);
        $this->assertSame('P-1', $issue->part_code);
        $this->assertSame('Issue created.', $issue->history[0]->summary);
        $updated = $service->save([...$values, 'status' => 'Closed', 'dateClosed' => '2026-12-28', 'expectedUpdatedAt' => $issue->updated_at->utc()->format('Y-m-d\TH:i:s.v\Z')], $actor, $audit, $issue);
        $this->assertSame('Closed', $updated->status);
        $this->assertCount(2, $updated->history);
        $this->assertSame('Issue updated. Status: Open to Closed.', $updated->history[1]->summary);
        $this->assertSame(2, DB::table('audit_events')->where('entity_type', 'issue')->count());
    }
    public function test_new_issue_requires_available_project(): void {
        $actor = User::create(['id' => 'issue-admin-2', 'name' => 'Admin', 'email' => 'issue-admin2@example.test', 'role' => 'Superadmin', 'status' => 'Active']);
        try {
            app(IssueService::class)->save(['dateFound' => '2026-12-27', 'errorDescription' => 'Mismatch', 'preparedBy' => 'A', 'foundBy' => 'B', 'action' => 'Correct', 'status' => 'Open'], $actor, app(AuditWriter::class));
            $this->fail('Projectless new issue should be rejected');
        } catch (ValidationException $e) { $this->assertArrayHasKey('incomingDesignId', $e->errors()); }
        $this->assertSame(0, DB::table('issues')->count());
    }
}
