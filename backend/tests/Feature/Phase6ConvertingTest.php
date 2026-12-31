<?php
namespace Tests\Feature;

use App\Models\User;
use App\Services\AuditWriter;
use App\Services\ProjectActionService;
use App\Services\ProjectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use Tests\Concerns\HasActiveDrawing;

class Phase6ConvertingTest extends TestCase {
    use RefreshDatabase;
    use HasActiveDrawing;

    private function actor(): User {
        return User::create(['id' => 'converting-designer', 'name' => 'Designer', 'email' => 'converting@example.test', 'role' => 'Designer', 'status' => 'Active']);
    }
    private function ready(string $kind): array {
        return ['status' => 'ready', 'requirementType' => $kind, 'requestedBy' => 'Designer', 'supplier' => '',
            'orderDate' => '', 'expectedDate' => '', 'arrivalDate' => '', 'invoiceNumber' => '', 'price' => '1000', 'remark' => 'Ready'];
    }
    public function test_parallel_requirements_remain_independent_and_keep_history(): void {
        $actor = $this->actor(); $service = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_production', 'pic' => 'Designer', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '', 'mainData' => ['custName' => 'Acme', 'component' => 'Box']], $actor);
        $project = $service->act($project->id, $actor, 0, 'preparation', [
            'route' => 'by_production', 'materialRequested' => true, 'preparationOrders' => ['tooling','rubber'],
            'toolingRequirement' => $this->ready('Tooling'), 'rubberRequirement' => $this->ready('Rubber'),
        ], $audit);
        $project = $service->act($project->id, $actor, 1, 'submit_drawing', ['drawingLink' => 'https://example.test/drawing.pdf'], $audit);
        $project = $service->act($project->id, $actor, 2, 'review_advance', ['pic' => 'Designer', 'description' => 'Reviewed'], $audit);
        $project = $this->giveActiveDrawing($project);
        $this->assertSame('converting-production', $project->workflow->stage);
        $project = $service->act($project->id, $actor, 3, 'save_requirement', ['kind' => 'tooling', 'detail' => $this->ready('Tooling'), 'continueWorkflow' => true], $audit);
        $this->assertSame('converting-production', $project->workflow->stage);
        $this->assertTrue((bool) $project->workflow->tooling_forwarded);
        $this->assertFalse((bool) $project->workflow->rubber_forwarded);
        $project = $service->act($project->id, $actor, 4, 'save_requirement', ['kind' => 'rubber', 'detail' => $this->ready('Rubber'), 'continueWorkflow' => true], $audit);
        $this->assertSame('converting-production', $project->workflow->stage);
        $this->assertDatabaseHas('requirements', ['project_id' => $project->id, 'kind' => 'tooling', 'sequence' => 1, 'continued' => true]);
        $this->assertDatabaseHas('requirements', ['project_id' => $project->id, 'kind' => 'rubber', 'sequence' => 1, 'continued' => true]);
        $this->assertSame(2, DB::table('requirements')->where('project_id', $project->id)->count());
        $mi = ['miNumber' => 'MI-1', 'status' => 'draft', 'requestedBy' => 'Designer', 'requestDate' => '', 'material' => 'Board', 'quantity' => '', 'unit' => 'sheet', 'remark' => 'Draft'];
        $project = $service->act($project->id, $actor, 5, 'save_material_request', ['detail' => $mi, 'continueWorkflow' => false], $audit);
        $this->assertSame('converting-production', $project->workflow->stage);
        $this->assertFalse((bool) $project->workflow->material_ready);
        $project = $service->act($project->id, $actor, 6, 'save_material_request', ['detail' => [...$mi, 'status' => 'released', 'requestDate' => '2026-12-28', 'quantity' => '1', 'remark' => 'Released'], 'continueWorkflow' => true], $audit);
        $this->assertSame('sample-progress', $project->workflow->stage);
        $this->assertSame(2, DB::table('material_requests')->where('project_id', $project->id)->count());
        $this->assertSame('material_request', $project->history[$project->history->count() - 2]->process);
        $project = $service->act($project->id, $actor, 7, 'save_requirement', ['kind' => 'tooling', 'detail' => [...$this->ready('Tooling'), 'remark' => 'Repeat'], 'saveMode' => 'repeat', 'continueWorkflow' => false], $audit);
        $this->assertSame('sample-progress', $project->workflow->stage);
        $this->assertDatabaseHas('requirements', ['project_id' => $project->id, 'kind' => 'tooling', 'sequence' => 2, 'continued' => false]);
        $project = $service->act($project->id, $actor, 8, 'save_requirement', ['kind' => 'tooling', 'detail' => [...$this->ready('Tooling'), 'remark' => 'Repeat completed'], 'continueWorkflow' => true], $audit);
        $this->assertSame('sample-progress', $project->workflow->stage);
        $this->assertDatabaseHas('requirements', ['project_id' => $project->id, 'kind' => 'tooling', 'sequence' => 1, 'continued' => true]);
        $this->assertDatabaseHas('requirements', ['project_id' => $project->id, 'kind' => 'tooling', 'sequence' => 2, 'continued' => true]);
        $project = $service->act($project->id, $actor, 9, 'complete_sample_progress', ['sample' => ['pic' => 'Designer', 'sampleNumber' => 'SMP-1', 'notes' => 'Ready for QC']], $audit);
        $this->assertSame('quality-control', $project->workflow->stage);
        $this->assertDatabaseHas('sample_progress', ['project_id' => $project->id, 'sequence' => 1, 'sample_number' => 'SMP-1']);
        $this->assertSame('sample_progress', $project->history[$project->history->count() - 2]->process);
        $presented = app(\App\Services\ProjectPresenter::class)->order($project);
        $this->assertCount(2, $presented['materialRequests']);
        $this->assertSame('SMP-1', $presented['sampleProgress'][0]['sampleNumber']);
        try {
            $service->act($project->id, $actor, 10, 'save_requirement', ['kind' => 'tooling', 'detail' => $this->ready('Tooling')], $audit);
            $this->fail('QC project accepted a requirement update.');
        } catch (\Illuminate\Validation\ValidationException $e) {
            $this->assertArrayHasKey('stage', $e->errors());
        }
    }
    public function test_standalone_requirement_continue_routes_to_mi_without_erasing_initial_record(): void {
        $actor = $this->actor(); $service = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $project = app(ProjectService::class)->createStandalone('tooling', [
            'customer' => 'Acme', 'product' => 'Box', 'priority' => 'Medium', 'requirement' => $this->ready('Tooling'),
        ], false, $actor);
        $updated = $service->act($project->id, $actor, 0, 'save_requirement', [
            'kind' => 'tooling', 'detail' => $this->ready('Tooling'), 'continueWorkflow' => true,
        ], $audit);
        $this->assertSame('material-request', $updated->workflow->stage);
        $this->assertSame(1, DB::table('requirements')->where('project_id', $project->id)->count());
        $this->assertDatabaseHas('requirements', ['project_id' => $project->id, 'sequence' => 1, 'continued' => true]);
        $this->assertSame('Tooling order #1 completed.', $updated->history[$updated->history->count() - 2]->change_summary);
    }
}
