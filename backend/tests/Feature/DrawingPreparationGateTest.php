<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\AuditWriter;
use App\Services\ProjectActionService;
use App\Services\ProjectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class DrawingPreparationGateTest extends TestCase {
    use RefreshDatabase;

    private function actor(): User {
        return User::create(['id' => 'gate-designer', 'name' => 'Designer', 'email' => 'gate@example.test', 'role' => 'Designer', 'status' => 'Active']);
    }
    private function project(User $actor, string $route) {
        return app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '',
            'preparationType' => $route === 'offset' ? 'offset' : 'converting',
            'convertingRoute' => $route === 'offset' ? '' : $route, 'pic' => 'Designer',
            'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
            'mainData' => ['custName' => 'Gate Customer', 'component' => 'Box', 'boardQua' => 'Board']], $actor);
    }
    private function material(): array {
        return ['miNumber' => 'MI-GATE', 'status' => 'released', 'requestedBy' => 'Designer',
            'requestDate' => '2026-12-29', 'material' => 'Board', 'quantity' => '1', 'unit' => 'sheet', 'remark' => ''];
    }
    private function drawing(User $actor, string $id, int $version) {
        return $this->actingAs($actor, 'web')->post('/api/v1/projects/'.$id.'/drawing', [
            'lockVersion' => $version, 'designFile' => UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.7 drawing'),
        ]);
    }
    private function requirement(string $kind): array {
        return ['status' => 'ready', 'requirementType' => ucfirst($kind), 'requestedBy' => 'Designer',
            'supplier' => '', 'orderDate' => '', 'expectedDate' => '', 'arrivalDate' => '',
            'invoiceNumber' => '', 'price' => '1', 'remark' => ''];
    }
    public function test_production_direct_api_cannot_skip_tooling_or_rubber(): void {
        Storage::fake('private');
        $actor = $this->actor(); $actions = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $project = $this->project($actor, 'by_production');
        $project = $actions->act($project->id, $actor, 0, 'preparation', [
            'route' => 'by_production', 'preparationOrders' => [], 'materialRequested' => false, 'remark' => '',
        ], $audit);
        $this->assertEqualsCanonicalizing(['tooling','rubber'], DB::table('project_preparation_selections')->where('project_id', $project->id)->pluck('kind')->all());
        $plan = DB::table('process_history')->where('project_id', $project->id)->where('process', 'incoming_preparation')->first();
        $this->assertStringContainsString('Order Tooling', $plan->change_summary);
        $this->assertStringContainsString('Order Rubber', $plan->change_summary);
        $this->assertStringContainsString('Request Material', $plan->change_summary);
        $this->assertSame(0, DB::table('requirements')->where('project_id', $project->id)->count());
        $project = $actions->act($project->id, $actor, 1, 'submit_drawing', ['drawingLink' => 'https://example.test/link.pdf'], $audit);
        $project = $actions->act($project->id, $actor, 2, 'review_advance', [], $audit);
        $this->drawing($actor, $project->id, 3)->assertOk();
        $project = $actions->act($project->id, $actor, 4, 'save_material_request', ['detail' => $this->material(), 'continueWorkflow' => true], $audit);
        $this->assertSame('converting-production', $project->workflow->stage);
        $project = $actions->act($project->id, $actor, 5, 'save_requirement', ['kind' => 'tooling', 'detail' => $this->requirement('tooling'), 'continueWorkflow' => true], $audit);
        $this->assertSame('converting-production', $project->workflow->stage);
        $project = $actions->act($project->id, $actor, 6, 'save_requirement', ['kind' => 'rubber', 'detail' => $this->requirement('rubber'), 'continueWorkflow' => true], $audit);
        $this->assertSame('sample-progress', $project->workflow->stage);
        $this->assertSame(2, DB::table('requirements')->where('project_id', $project->id)->count());
    }
    public function test_active_project_with_old_partial_selection_can_finish_without_duplicate_records(): void {
        Storage::fake('private');
        $actor = $this->actor(); $actions = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $project = $this->project($actor, 'by_production');
        $project = $actions->act($project->id, $actor, 0, 'preparation', [
            'route' => 'by_production', 'toolingRequirement' => $this->requirement('tooling'),
        ], $audit);
        DB::table('project_preparation_selections')->where('project_id', $project->id)->where('kind', 'rubber')->delete();
        $project = $actions->act($project->id, $actor, 1, 'submit_drawing', ['drawingLink' => 'https://example.test/link.pdf'], $audit);
        $project = $actions->act($project->id, $actor, 2, 'review_advance', [], $audit);
        $project = $actions->act($project->id, $actor, 3, 'save_requirement', ['kind' => 'tooling', 'detail' => $this->requirement('tooling'), 'continueWorkflow' => true], $audit);
        $project = $actions->act($project->id, $actor, 4, 'save_material_request', ['detail' => $this->material(), 'continueWorkflow' => true], $audit);
        $this->drawing($actor, $project->id, 5)->assertOk();
        $this->assertSame('converting-production', $project->fresh('workflow')->workflow->stage);
        $this->assertEqualsCanonicalizing(['tooling','rubber'], app(\App\Services\ProjectPresenter::class)->order($project->fresh('workflow'))['workflow']['preparationOrders']);
        $project = $actions->act($project->id, $actor, 6, 'save_requirement', ['kind' => 'rubber', 'detail' => $this->requirement('rubber'), 'continueWorkflow' => true], $audit);
        $this->assertSame('sample-progress', $project->workflow->stage);
        $this->assertSame(1, DB::table('requirements')->where('project_id', $project->id)->where('kind', 'tooling')->count());
        $this->assertSame(1, DB::table('requirements')->where('project_id', $project->id)->where('kind', 'rubber')->count());
        $this->assertSame(1, DB::table('process_history')->where('project_id', $project->id)->where('process', 'Sample Process')->count());
    }
    public function test_production_gate_handles_each_last_preparation_and_empty_remarks(): void {
        Storage::fake('private');
        $actor = $this->actor(); $actions = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        foreach (['tooling', 'rubber', 'material'] as $last) {
            $project = $this->project($actor, 'by_production');
            $project = $actions->act($project->id, $actor, 0, 'preparation', [
                'route' => 'by_production', 'preparationOrders' => ['tooling','rubber'],
                'toolingRequirement' => $this->requirement('tooling'), 'rubberRequirement' => $this->requirement('rubber'),
            ], $audit);
            $project = $actions->act($project->id, $actor, 1, 'submit_drawing', ['drawingLink' => 'https://example.test/link.pdf'], $audit);
            $project = $actions->act($project->id, $actor, 2, 'review_advance', [], $audit);
            $order = array_values(array_diff(['tooling', 'rubber', 'material'], [$last]));
            $order[] = $last;
            $version = 3;
            foreach ($order as $kind) {
                $action = $kind === 'material' ? 'save_material_request' : 'save_requirement';
                $values = $kind === 'material' ? ['detail' => $this->material(), 'continueWorkflow' => true]
                    : ['kind' => $kind, 'detail' => $this->requirement($kind), 'continueWorkflow' => true];
                $project = $actions->act($project->id, $actor, $version++, $action, $values, $audit);
                $this->assertSame('converting-production', $project->workflow->stage);
            }
            $this->assertSame(2, DB::table('requirements')->where('project_id', $project->id)->where('continued', true)->count());
            $this->assertSame(1, DB::table('material_requests')->where('project_id', $project->id)->count());
            $this->drawing($actor, $project->id, $version)->assertOk();
            $this->assertSame('sample-progress', $project->fresh('workflow')->workflow->stage);
            $this->assertSame(1, DB::table('process_history')->where('project_id', $project->id)->where('process', 'Sample Process')->count());
        }
    }
    public function test_design_material_is_saved_without_drawing_then_upload_releases_gate_once(): void {
        Storage::fake('private');
        $actor = $this->actor(); $actions = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $project = $this->project($actor, 'by_design');
        $project = $actions->act($project->id, $actor, 0, 'preparation', ['route' => 'by_design'], $audit);
        $project = $actions->act($project->id, $actor, 1, 'submit_drawing', ['drawingLink' => 'https://example.test/legacy.pdf'], $audit);
        $project = $actions->act($project->id, $actor, 2, 'review_advance', [], $audit);
        $this->assertSame('converting-design', $project->workflow->stage);
        $project = $actions->act($project->id, $actor, 3, 'save_material_request', ['detail' => $this->material(), 'continueWorkflow' => true], $audit);
        $this->assertSame('converting-design', $project->workflow->stage);
        $this->assertSame(0, DB::table('project_preparation_selections')->where('project_id', $project->id)->count());
        $this->assertDatabaseHas('material_requests', ['project_id' => $project->id, 'mi_number' => 'MI-GATE']);
        $this->drawing($actor, $project->id, 3)->assertStatus(409);
        $this->assertSame('converting-design', $project->fresh('workflow')->workflow->stage);
        $this->drawing($actor, $project->id, 4)->assertOk();
        $this->assertSame('sample-progress', $project->fresh('workflow')->workflow->stage);
        $saved = $this->getJson('/api/v1/projects/'.$project->id)->assertOk()->json('data.project');
        $this->assertSame('sample-progress', $saved['stage']);
        $this->assertTrue($saved['workflow']['drawingAvailable']);
        $this->assertSame(1, DB::table('process_history')->where('project_id', $project->id)->where('process', 'Sample Process')->count());
        $this->assertSame(1, DB::table('audit_events')->where('entity_id', $project->id)->where('action', 'drawing_gate_released')->count());
        $this->drawing($actor, $project->id, 5)->assertOk();
        $this->assertSame(1, DB::table('process_history')->where('project_id', $project->id)->where('process', 'Sample Process')->count());
    }
    public function test_offset_preparations_wait_for_real_drawing_before_press(): void {
        Storage::fake('private');
        $actor = $this->actor(); $actions = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $project = $this->project($actor, 'offset');
        $project = $actions->act($project->id, $actor, 0, 'offset_prepress', ['saveAction' => 'continue', 'detail' => [
            'proofColor' => 'Ready', 'plot' => 'Ready', 'plate' => 'Ready', 'ink' => 'Ready']], $audit);
        $project = $actions->act($project->id, $actor, 1, 'offset_plan_submit', ['rows' => []], $audit);
        $project = $actions->act($project->id, $actor, 2, 'offset_material', ['saveAction' => 'continue', 'detail' => [
            'status' => 'released', 'requestDate' => '2026-12-29', 'quantity' => '1', 'unit' => 'sheet']], $audit);
        $this->assertSame('offset-material-request', $project->workflow->stage);
        $this->assertDatabaseHas('offset_preparation_progress', ['project_id' => $project->id, 'step' => 'material']);
        $this->drawing($actor, $project->id, 3)->assertOk();
        $this->assertSame('offset-press', $project->fresh('workflow')->workflow->stage);
        $this->assertSame(1, DB::table('process_history')->where('project_id', $project->id)->where('process', 'offset_printing_routed')->count());
    }
    public function test_failed_or_unauthorized_drawing_upload_keeps_preparation_and_history(): void {
        Storage::fake('private');
        $actor = $this->actor(); $actions = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $project = $this->project($actor, 'by_design');
        $project = $actions->act($project->id, $actor, 0, 'preparation', ['route' => 'by_design'], $audit);
        $project = $actions->act($project->id, $actor, 1, 'submit_drawing', ['drawingLink' => 'https://example.test/link.pdf'], $audit);
        $project = $actions->act($project->id, $actor, 2, 'review_advance', [], $audit);
        $this->actingAs($actor, 'web')->postJson('/api/v1/projects/'.$project->id.'/actions', [
            'action' => 'save_material_request', 'lockVersion' => 3,
            'values' => ['detail' => [...$this->material(), 'quantity' => ''], 'continueWorkflow' => true],
        ])->assertUnprocessable();
        $project = $actions->act($project->id, $actor, 3, 'save_material_request', ['detail' => $this->material(), 'continueWorkflow' => true], $audit);
        $historyCount = DB::table('process_history')->where('project_id', $project->id)->count();
        $this->actingAs($actor, 'web')->post('/api/v1/projects/'.$project->id.'/drawing', [
            'lockVersion' => 4, 'designFile' => UploadedFile::fake()->createWithContent('empty.pdf', ''),
        ])->assertUnprocessable();
        $intern = User::create(['id' => 'gate-intern', 'name' => 'Intern', 'email' => 'intern-gate@example.test', 'role' => 'Intern', 'status' => 'Active']);
        $this->app['auth']->forgetGuards();
        $this->actingAs($intern, 'sanctum')->post('/api/v1/projects/'.$project->id.'/drawing', [
            'lockVersion' => 4, 'designFile' => UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.7 unauthorized'),
        ])->assertForbidden();
        $this->assertSame('converting-design', $project->fresh('workflow')->workflow->stage);
        $this->assertSame(4, $project->fresh()->lock_version);
        $this->assertSame($historyCount, DB::table('process_history')->where('project_id', $project->id)->count());
        $this->assertSame(0, DB::table('file_assets')->where('source_kind', 'drawing')->count());
        $this->assertDatabaseHas('material_requests', ['project_id' => $project->id, 'mi_number' => 'MI-GATE']);
    }
}
