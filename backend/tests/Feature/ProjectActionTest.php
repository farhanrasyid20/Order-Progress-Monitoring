<?php
namespace Tests\Feature;

use App\Models\User;
use App\Services\AuditWriter;
use App\Services\ProjectActionService;
use App\Services\ProjectService;
use App\Services\ProjectPresenter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class ProjectActionTest extends TestCase {
    use RefreshDatabase;
    public function test_incoming_design_history_drawing_and_approval(): void {
        $actor = User::create(['id' => 'designer-3', 'name' => 'Designer', 'email' => 'designer3@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_production', 'pic' => 'D', 'projectDate' => '2026-12-27', 'deadline' => '2027-01-02', 'drawingLink' => '', 'mainData' => []], $actor);
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $detail = ['status' => 'ready', 'requirementType' => 'Die', 'requestedBy' => 'D', 'price' => '1000'];
        $project = $service->act($project->id, $actor, 0, 'preparation', ['route' => 'by_production', 'preparationOrders' => ['tooling', 'rubber'], 'toolingRequirement' => $detail, 'rubberRequirement' => $detail, 'materialRequested' => true, 'remark' => 'Prepare'], $audit);
        $this->assertSame('design-progress', $project->workflow->stage);
        $this->assertSame(1, $project->lock_version);
        $this->assertEqualsCanonicalizing(['tooling','rubber'], DB::table('project_preparation_selections')->where('project_id', $project->id)->pluck('kind')->all());
        $this->assertCount(5, $project->history);
        $this->assertSame('incoming_preparation', $project->history[1]->process);
        $project = $service->act($project->id, $actor, 1, 'submit_drawing', ['drawingLink' => 'https://example.test/drawing.pdf', 'pic' => 'D', 'notes' => 'Ready'], $audit);
        $this->assertSame('review-approval', $project->workflow->stage);
        $this->assertCount(7, $project->history);
        $project = $service->act($project->id, $actor, 2, 'design_decision', ['decision' => 'approve'], $audit);
        $this->assertSame('converting-production', $project->workflow->stage);
        $this->assertCount(9, $project->history);
        $this->assertSame(3, DB::table('audit_events')->count());
    }
    public function test_initial_requirement_is_saved_with_sequence_and_history(): void {
        $actor = User::create(['id' => 'designer-4', 'name' => 'Designer', 'email' => 'designer4@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_production', 'pic' => 'D', 'projectDate' => '2026-12-27', 'deadline' => '2027-01-02', 'drawingLink' => '', 'mainData' => []], $actor);
        $detail = ['status' => 'ready', 'requirementType' => 'Die', 'requestedBy' => 'D', 'supplier' => '', 'orderDate' => '', 'expectedDate' => '', 'arrivalDate' => '', 'invoiceNumber' => '', 'price' => '1000', 'remark' => 'Ready'];
        $project = app(ProjectActionService::class)->act($project->id, $actor, 0, 'preparation', ['route' => 'by_production', 'preparationOrders' => ['tooling'], 'toolingRequirement' => $detail, 'materialRequested' => false, 'remark' => ''], app(AuditWriter::class));
        $this->assertDatabaseHas('requirements', ['project_id' => $project->id, 'kind' => 'tooling', 'sequence' => 1, 'status' => 'ready']);
        $this->assertSame(['new_project','incoming_preparation','tooling_requirement','Progress Drawing'], $project->history->pluck('process')->all());
        $presented = app(ProjectPresenter::class)->order($project);
        $this->assertSame('ready', $presented['toolingOrders'][0]['status']);
        $this->assertEqualsCanonicalizing(['tooling','rubber'], $presented['workflow']['preparationOrders']);
    }
    public function test_stale_version_rejects_mutation_without_history_or_audit(): void {
        $actor = User::create(['id' => 'designer-5', 'name' => 'Designer', 'email' => 'designer5@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'pic' => 'D', 'projectDate' => '2026-12-27', 'deadline' => '2027-01-02', 'drawingLink' => '', 'mainData' => []], $actor);
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $service->act($project->id, $actor, 0, 'drawing_status', ['status' => 'drawing_available'], $audit);
        $same = $service->act($project->id, $actor, 1, 'drawing_status', ['status' => 'drawing_available'], $audit);
        $this->assertSame(1, $same->lock_version);
        $this->assertSame('Drawing status changed to Drawing Available.', $same->history->last()->change_summary);
        try { $service->act($project->id, $actor, 0, 'drawing_status', ['status' => 'reviewed_by_superior'], $audit); $this->fail('Expected version conflict'); }
        catch (HttpException $e) { $this->assertSame(409, $e->getStatusCode()); }
        $this->assertSame(2, DB::table('process_history')->where('project_id', $project->id)->count());
        $this->assertSame(1, DB::table('audit_events')->where('project_id', $project->id)->count());
    }
    public function test_network_drawing_path_retains_metadata(): void {
        $actor = User::create(['id' => 'designer-6', 'name' => 'Designer', 'email' => 'designer6@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'pic' => 'D', 'projectDate' => '2026-12-27', 'deadline' => '2027-01-02', 'drawingLink' => '', 'mainData' => []], $actor);
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $service->act($project->id, $actor, 0, 'preparation', ['route' => 'by_design', 'materialRequested' => false], $audit);
        $path = chr(92).chr(92).'server'.chr(92).'drawing.pdf';
        $project = $service->act($project->id, $actor, 1, 'submit_drawing', ['drawingLink' => $path, 'notes' => 'Ready'], $audit);
        $this->assertSame('file://server/drawing.pdf', $project->workflow->drawing_link);
        $this->assertSame($path, $project->workflow->drawing_network_path);
        $this->assertSame('drawing.pdf', $project->workflow->drawing_file_name);
    }
    public function test_design_revision_returns_to_drawing_with_revision_display(): void {
        $actor = User::create(['id' => 'designer-7', 'name' => 'Designer', 'email' => 'designer7@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'pic' => 'D', 'projectDate' => '2026-12-27', 'deadline' => '2027-01-02', 'drawingLink' => '', 'mainData' => []], $actor);
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $service->act($project->id, $actor, 0, 'preparation', ['route' => 'by_design', 'materialRequested' => false], $audit);
        $service->act($project->id, $actor, 1, 'submit_drawing', ['drawingLink' => 'https://example.test/drawing.pdf', 'notes' => 'Ready'], $audit);
        $project = $service->act($project->id, $actor, 2, 'design_decision', ['decision' => 'revision'], $audit);
        $this->assertSame('design-progress', $project->workflow->stage);
        $this->assertSame('Revision', $project->workflow->display_status);
        $this->assertSame('warning', $project->workflow->display_tone);
        $this->assertSame('in_progress', $project->workflow->current_status);
        $this->assertSame('design_decision', $project->history[$project->history->count() - 2]->process);
    }
    public function test_preparation_requires_selected_details_dates_and_material_request(): void {
        $actor = User::create(['id' => 'designer-8', 'name' => 'Designer', 'email' => 'designer8@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_production', 'pic' => 'D', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '', 'mainData' => []], $actor);
        $action = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $values = ['route' => 'by_production', 'preparationOrders' => ['tooling'], 'materialRequested' => true];
        foreach ([
            [...$values, 'toolingRequirement' => ['status' => 'invalid', 'requirementType' => 'Die', 'requestedBy' => 'D', 'orderDate' => '2026-12-27', 'expectedDate' => '2027-01-02']],
            [...$values, 'toolingRequirement' => ['status' => 'ordered', 'requirementType' => 'Die', 'requestedBy' => 'D']],
        ] as $invalid) {
            try { $action->act($project->id, $actor, 0, 'preparation', $invalid, $audit); $this->fail('Expected invalid preparation'); }
            catch (\Illuminate\Validation\ValidationException $e) { $this->assertNotEmpty($e->errors()); }
        }
        $this->assertSame('order', $project->fresh()->workflow->stage);
        $this->assertSame(1, DB::table('process_history')->where('project_id', $project->id)->count());
        $this->assertSame(0, DB::table('audit_events')->where('project_id', $project->id)->count());
        $valid = [...$values, 'toolingRequirement' => ['status' => 'ordered', 'requirementType' => 'Die', 'requestedBy' => 'D', 'orderDate' => '2026-12-27', 'expectedDate' => '2027-01-02']];
        $updated = $action->act($project->id, $actor, 0, 'preparation', $valid, $audit);
        $this->assertSame('design-progress', $updated->workflow->stage);
        $this->assertSame('ordered', DB::table('requirements')->where('project_id', $project->id)->value('status'));
    }
    public function test_incoming_requirement_update_keeps_sequence_and_rejects_stale_version(): void {
        $actor = User::create(['id' => 'designer-9', 'name' => 'Designer', 'email' => 'designer9@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_production', 'pic' => 'D', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '', 'mainData' => []], $actor);
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $ready = ['status' => 'ready', 'requirementType' => 'Die', 'requestedBy' => 'D', 'price' => '1000', 'remark' => 'Initial'];
        $service->act($project->id, $actor, 0, 'preparation', ['route' => 'by_production', 'preparationOrders' => ['tooling'], 'materialRequested' => true, 'toolingRequirement' => $ready], $audit);
        try { $service->act($project->id, $actor, 1, 'incoming_requirement_update', ['kind' => 'tooling', 'detail' => $ready, 'snapshot' => 'null'], $audit); $this->fail('Expected stale requirement snapshot'); }
        catch (HttpException $e) { $this->assertSame(409, $e->getStatusCode()); }
        $updated = $service->act($project->id, $actor, 1, 'incoming_requirement_update', ['kind' => 'tooling', 'detail' => [...$ready, 'remark' => 'Updated']], $audit);
        $this->assertSame(1, DB::table('requirements')->where('project_id', $project->id)->count());
        $this->assertDatabaseHas('requirements', ['project_id' => $project->id, 'kind' => 'tooling', 'sequence' => 1, 'remark' => 'Updated']);
        $this->assertTrue((bool) $updated->workflow->tooling_ready);
        $this->assertSame('Tooling requirement updated from Incoming Design.', $updated->history->last()->change_summary);
        try { $service->act($project->id, $actor, 1, 'incoming_requirement_update', ['kind' => 'tooling', 'detail' => $ready], $audit); $this->fail('Expected conflict'); }
        catch (HttpException $e) { $this->assertSame(409, $e->getStatusCode()); }
        $this->assertSame(5, DB::table('process_history')->where('project_id', $project->id)->count());
    }
    public function test_review_handoff_matches_existing_advance_action(): void {
        $actor = User::create(['id' => 'designer-review', 'name' => 'Designer', 'email' => 'review@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'pic' => 'Designer', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '', 'mainData' => ['custName' => 'Acme', 'component' => 'Box']], $actor);
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $service->act($project->id, $actor, 0, 'preparation', ['route' => 'by_design', 'materialRequested' => false], $audit);
        $service->act($project->id, $actor, 1, 'submit_drawing', ['drawingLink' => 'https://example.test/drawing.pdf', 'notes' => 'Ready'], $audit);
        $project = $service->act($project->id, $actor, 2, 'review_advance', ['pic' => 'Designer', 'description' => 'Review: 123 - approved'], $audit);
        $this->assertSame('converting-design', $project->workflow->stage);
        $this->assertNull($project->workflow->design_decision);
        $this->assertSame('Review: 123 - approved', $project->description);
        $this->assertSame('handoff_details_updated', $project->history[$project->history->count() - 2]->process);
        $this->assertSame('review-approval', $project->history[$project->history->count() - 2]->stage);
    }
}
