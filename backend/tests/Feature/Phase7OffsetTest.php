<?php
namespace Tests\Feature;

use App\Models\User;
use App\Services\AuditWriter;
use App\Services\ProjectActionService;
use App\Services\ProjectPresenter;
use App\Services\ProjectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use Tests\Concerns\HasActiveDrawing;

class Phase7OffsetTest extends TestCase {
    use RefreshDatabase;
    use HasActiveDrawing;

    private function actor(): User { return User::create(['id' => 'offset-designer', 'name' => 'Designer', 'email' => 'offset@example.test', 'role' => 'Designer', 'status' => 'Active']); }
    private function project(User $actor) {
        return $this->giveActiveDrawing(app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'offset', 'convertingRoute' => '',
            'pic' => 'Designer', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
            'mainData' => ['custName' => 'Offset Customer', 'component' => 'Offset Box', 'boardQua' => 'Board']], $actor));
    }
    private function prepress(): array { return ['noJoPnCode' => '', 'idPlate' => '', 'plateType' => '', 'fgQuantity' => '',
        'proofColor' => 'Ready', 'plot' => 'Ready', 'plate' => 'Ready', 'ink' => 'Ready', 'remark' => 'Ready']; }
    private function tooling(): array { return ['mcNo' => 'MC-1', 'status' => 'ready', 'grammage' => '230 gsm',
        'priority' => 'Medium', 'machine' => 'Auto Haido', 'orderDate' => '', 'expectedDate' => '', 'receivedDate' => '',
        'supplier' => '', 'invoiceNumber' => '', 'price' => '', 'remark' => 'Ready']; }
    public function test_offset_material_gate_and_press_handoff_to_read_only_qc(): void {
        $actor = $this->actor(); $service = app(ProjectActionService::class); $audit = app(AuditWriter::class); $project = $this->project($actor);
        $this->assertSame('offset-prepress', $project->workflow->stage);
        $project = $service->act($project->id, $actor, 0, 'offset_prepress', ['saveAction' => 'continue', 'detail' => $this->prepress()], $audit);
        $this->assertSame('offset-prepress', $project->workflow->stage);
        $project = $service->act($project->id, $actor, 1, 'offset_plan_submit', ['rows' => [], 'remark' => 'Material only'], $audit);
        $this->assertSame('offset-material-request', $project->workflow->stage);
        $this->assertDatabaseHas('offset_branch_submissions', ['project_id' => $project->id, 'kind' => 'material']);
        $project = $service->act($project->id, $actor, 2, 'offset_material', ['saveAction' => 'draft', 'detail' => [
            'status' => 'requested', 'requestDate' => '2026-12-28', 'quantity' => '1', 'unit' => 'sheet', 'remark' => 'Draft']], $audit);
        $this->assertSame('offset-material-request', $project->workflow->stage);
        $project = $service->act($project->id, $actor, 3, 'offset_material', ['saveAction' => 'continue', 'detail' => [
            'status' => 'released', 'requestDate' => '2026-12-28', 'quantity' => '1', 'unit' => 'sheet', 'remark' => 'Released']], $audit);
        $this->assertSame('offset-press', $project->workflow->stage);
        $this->assertSame('offset_printing_routed', $project->history->last()->process);
        $presented = app(ProjectPresenter::class)->order($project);
        $this->assertSame('released', $presented['materialRequests'][0]['status']);
        $this->assertCount(1, $presented['offsetPreparationRecords']);
        $this->assertNotEmpty($presented['offsetPreparationProgress']['material']['completion']);
        $submission = $presented['offsetPreparationRecords'][0];
        $expectedMaterialFingerprint = json_encode([$project->id, $submission['id'], $submission['createdAt'],
            [1, $presented['materialRequests'][0]['miNumber'], 'released', '2026-12-28', 'Board', '1', 'sheet'],
            'Board', 'Board', '', ''], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $this->assertSame($expectedMaterialFingerprint, $presented['offsetPreparationProgress']['material']['completion']['fingerprint']);
        $project = $service->act($project->id, $actor, 4, 'offset_printing', ['complete' => false, 'notes' => 'In process',
            'statuses' => ['printing' => 'Done', 'glue' => 'Waiting', 'finishing' => 'Waiting', 'diecut' => 'Waiting']], $audit);
        $this->assertSame('offset-press', $project->workflow->stage);
        $project = $service->act($project->id, $actor, 5, 'offset_printing', ['complete' => true, 'notes' => 'Finished',
            'statuses' => ['printing' => 'Done', 'glue' => 'Done', 'finishing' => 'Done', 'diecut' => 'Done']], $audit);
        $this->assertSame('quality-control', $project->workflow->stage);
        $this->assertSame('Finished', $project->description);
        $this->assertDatabaseHas('offset_printing', ['project_id' => $project->id, 'printing_status' => 'Done']);
    }
    public function test_tooling_and_varnish_are_independent_and_history_remains_after_drafts(): void {
        $actor = $this->actor(); $service = app(ProjectActionService::class); $audit = app(AuditWriter::class); $project = $this->project($actor);
        $project = $service->act($project->id, $actor, 0, 'offset_plan_draft', ['plan' => [
            'material' => ['state' => 'draft'], 'tooling' => ['state' => 'draft', 'draft' => $this->tooling()],
            'varnish' => ['state' => 'draft'], 'remark' => 'Three branches']], $audit);
        $this->assertSame('draft', app(ProjectPresenter::class)->order($project)['offsetPreparationPlan']['tooling']['state']);
        $project = $service->act($project->id, $actor, 1, 'offset_plan_submit', [
            'rows' => ['tooling','varnish'], 'toolingDraft' => $this->tooling(), 'remark' => 'Three branches'], $audit);
        $this->assertSame('offset-material-request', $project->workflow->stage);
        $this->assertCount(3, app(ProjectPresenter::class)->order($project)['offsetPreparationRecords']);
        $project = $service->act($project->id, $actor, 2, 'offset_prepress', ['saveAction' => 'continue', 'detail' => $this->prepress()], $audit);
        $project = $service->act($project->id, $actor, 3, 'offset_tooling', ['saveAction' => 'continue', 'detail' => $this->tooling()], $audit);
        $this->assertSame('offset-material-request', $project->workflow->stage);
        $project = $service->act($project->id, $actor, 4, 'offset_material', ['saveAction' => 'continue', 'detail' => [
            'status' => 'released', 'requestDate' => '2026-12-28', 'quantity' => '2', 'unit' => 'sheet', 'remark' => 'Released']], $audit);
        $this->assertSame('offset-material-request', $project->workflow->stage);
        $project = $service->act($project->id, $actor, 5, 'offset_varnish', ['saveAction' => 'draft', 'detail' => [
            'status' => 'ordered', 'remark' => 'Pending']], $audit);
        $this->assertSame('offset-material-request', $project->workflow->stage);
        $project = $service->act($project->id, $actor, 6, 'offset_varnish', ['saveAction' => 'continue', 'detail' => [
            'status' => 'received', 'remark' => 'Received']], $audit);
        $this->assertSame('offset-press', $project->workflow->stage);
        $presented = app(ProjectPresenter::class)->order($project);
        $this->assertNotEmpty($presented['offsetVarnish']['completion']);
        $this->assertSame('ready', $presented['offsetToolingRecords'][0]['status']);
        $this->assertSame(json_encode([$project->id, null, null, [$project->project_no, '', '', '', 'Ready', 'Ready', 'Ready', 'Ready'],
            null, $project->project_no, 'Board', '', '', '', '', ''], JSON_UNESCAPED_SLASHES),
            $presented['offsetPreparationProgress']['prepress']['completion']['fingerprint']);
        $toolingBranch = collect($presented['offsetPreparationRecords'])->firstWhere('kind', 'tooling');
        $tooling = $presented['offsetToolingRecords'][0];
        $this->assertSame(json_encode([$project->id, $toolingBranch['id'], $toolingBranch['createdAt'],
            [$tooling['id'], 'MC-1', 'ready', '230 gsm', 'Medium', 'Auto Haido', '', '', '', '', ''],
            null, $project->project_no, 'Board', '', '', ''], JSON_UNESCAPED_SLASHES),
            $presented['offsetPreparationProgress']['tooling']['completion']['fingerprint']);
        $varnishBranch = collect($presented['offsetPreparationRecords'])->firstWhere('kind', 'varnish');
        $this->assertSame(json_encode([$project->id, $varnishBranch['id'], $varnishBranch['createdAt'], 'received', '', '', ''], JSON_UNESCAPED_SLASHES),
            $presented['offsetVarnish']['completion']['fingerprint']);
        $this->assertSame(1, DB::table('offset_tooling_records')->where('project_id', $project->id)->count());
        $this->assertSame(2, DB::table('offset_varnish')->where('project_id', $project->id)->value('revision'));
    }
    public function test_manual_tooling_is_projectless_authorized_and_snapshot_checked(): void {
        $designer = $this->actor(); $this->actingAs($designer, 'web');
        $input = [...$this->tooling(), 'customer' => 'Manual Customer', 'description' => 'Manual',
            'material' => 'Board', 'imposition' => '2', 'pic' => 'Designer'];
        $record = $this->postJson('/api/v1/offset/manual-tooling', $input)->assertCreated()->json('data.record');
        $this->assertSame('Manual Customer', $record['customer']);
        $this->assertDatabaseHas('offset_tooling_records', ['id' => $record['id'], 'project_id' => null]);
        $this->assertCount(1, $this->getJson('/api/v1/offset/manual-tooling')->assertOk()->json('data.records'));
        $updated = $this->putJson('/api/v1/offset/manual-tooling/'.$record['id'], [...$input, 'remark' => 'Updated',
            'expectedSnapshot' => json_encode($record, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)])->assertOk()->json('data.record');
        $this->assertSame('Updated', $updated['remark']);
        $this->putJson('/api/v1/offset/manual-tooling/'.$record['id'], [...$input, 'expectedSnapshot' => json_encode($record)])->assertStatus(409);
    }
    public function test_qc_cannot_manage_manual_tooling(): void {
        $qc = User::create(['id' => 'offset-qc', 'name' => 'QC', 'email' => 'offset-qc@example.test', 'role' => 'QC', 'status' => 'Active']);
        $this->actingAs($qc, 'web');
        $this->postJson('/api/v1/offset/manual-tooling', $this->tooling())->assertForbidden();
    }
    public function test_completed_prepress_protects_master_fields_and_stale_writes(): void {
        $actor = $this->actor(); $service = app(ProjectActionService::class); $audit = app(AuditWriter::class); $project = $this->project($actor);
        $project = $service->act($project->id, $actor, 0, 'offset_prepress', ['saveAction' => 'continue', 'detail' => $this->prepress()], $audit);
        $this->assertSame(1, $project->lock_version);
        try {
            $service->act($project->id, $actor, 1, 'edit', ['mainData' => ['custName' => 'Offset Customer', 'boardQua' => 'Changed']], $audit);
            $this->fail('Completed Offset specification was changed.');
        } catch (\Illuminate\Validation\ValidationException $e) {
            $this->assertArrayHasKey('mainData.board_qua', $e->errors());
        }
        $this->assertDatabaseHas('project_main_data', ['project_id' => $project->id, 'board_qua' => 'Board']);
        $this->assertDatabaseHas('projects', ['id' => $project->id, 'lock_version' => 1]);
        try {
            $service->act($project->id, $actor, 0, 'offset_plan_submit', ['rows' => [], 'remark' => 'Stale'], $audit);
            $this->fail('Stale Offset plan was accepted.');
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $e) {
            $this->assertSame(409, $e->getStatusCode());
        }
    }
    public function test_unfinished_parallel_branch_and_invalid_tooling_dates_cannot_open_press(): void {
        $actor = $this->actor(); $service = app(ProjectActionService::class); $audit = app(AuditWriter::class); $project = $this->project($actor);
        try {
            $service->act($project->id, $actor, 0, 'offset_plan_submit', ['rows' => ['tooling'], 'toolingDraft' => [
                ...$this->tooling(), 'status' => 'ordered'], 'remark' => 'Invalid'], $audit);
            $this->fail('Tooling without dates was submitted.');
        } catch (\Illuminate\Validation\ValidationException $e) {
            $this->assertArrayHasKey('tooling', $e->errors());
        }
        $this->assertDatabaseMissing('offset_preparation_plans', ['project_id' => $project->id]);
        $project = $service->act($project->id, $actor, 0, 'offset_plan_submit', ['rows' => ['tooling'],
            'toolingDraft' => $this->tooling(), 'remark' => 'Tooling selected'], $audit);
        $project = $service->act($project->id, $actor, 1, 'offset_prepress', ['saveAction' => 'continue', 'detail' => $this->prepress()], $audit);
        $project = $service->act($project->id, $actor, 2, 'offset_material', ['saveAction' => 'continue', 'detail' => [
            'status' => 'released', 'requestDate' => '2026-12-28', 'quantity' => '2', 'unit' => 'sheet', 'remark' => 'Released']], $audit);
        $this->assertSame('offset-material-request', $project->workflow->stage);
        $this->assertDatabaseMissing('process_history', ['project_id' => $project->id, 'process' => 'offset_printing_routed']);
        $project = $service->act($project->id, $actor, 3, 'offset_tooling', ['saveAction' => 'continue', 'detail' => $this->tooling()], $audit);
        $this->assertSame('offset-press', $project->workflow->stage);
    }
    public function test_offset_spk_keeps_project_identity_and_append_only_records(): void {
        $actor = $this->actor(); $service = app(ProjectActionService::class); $audit = app(AuditWriter::class); $project = $this->project($actor);
        $project->workflow->stage = 'offset-design'; $project->workflow->save();
        $detail = ['customer' => 'Offset Customer', 'productName' => 'Offset Box', 'fgQuantity' => '100',
            'paperType' => 'Board', 'grammage' => '230 gsm', 'planoSize' => '70x100', 'up' => '2', 'waste' => '5',
            'planoSheets' => '55', 'colors' => '4', 'machine' => 'Press', 'finishing' => 'Fold',
            'deadline' => '2026-12-28', 'remark' => 'First SPK', 'status' => 'design_offset'];
        $project = $service->act($project->id, $actor, 0, 'offset_spk', ['detail' => $detail, 'continueWorkflow' => false], $audit);
        $this->assertSame('offset-design', $project->workflow->stage);
        $project = $service->act($project->id, $actor, 1, 'offset_spk', ['detail' => [...$detail, 'remark' => 'Second SPK'], 'continueWorkflow' => true], $audit);
        $this->assertSame('offset-prepress', $project->workflow->stage);
        $spks = app(ProjectPresenter::class)->order($project)['offsetSpks'];
        $this->assertCount(2, $spks);
        $this->assertSame('design_offset', $spks[0]['status']);
        $this->assertSame('prepress', $spks[1]['status']);
        $this->assertSame($project->id, DB::table('offset_spks')->where('id', $spks[1]['id'])->value('project_id'));
    }
}
