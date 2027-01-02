<?php
namespace Tests\Feature;

use App\Models\User;
use App\Services\ProjectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectServiceTest extends TestCase {
    use RefreshDatabase;
    public function test_project_creation_keeps_one_workflow_row_and_lineage(): void {
        $actor = User::create(['id' => 'designer-1', 'name' => 'Designer', 'email' => 'designer@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $input = ['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'pic' => 'A', 'projectDate' => '2026-12-27', 'deadline' => '2027-01-02', 'drawingLink' => '', 'mainData' => ['custName' => 'Customer', 'partNo' => 'PN-CUSTOMER', 'component' => 'Box', 'remark' => 'Note']];
        $service = app(ProjectService::class);
        $first = $service->create($input, $actor);
        $this->assertSame('new', $first->entry_type);
        $this->assertSame($first->project_no, $first->root_project_no);
        $this->assertSame('order', $first->workflow->stage);
        $this->assertSame($first->id, $first->mainData->project_id);
        $this->assertCount(1, $first->history);
        $second = $service->create([...$input, 'entryType' => 'version_up', 'previousProjectCode' => $first->project_no], $actor);
        $this->assertSame($first->id, $second->source_project_id);
        $this->assertSame($first->project_no, $second->root_project_no);
        $this->assertSame(1, $second->version_number);
        $this->assertNotSame($first->project_no, $second->project_no);
    }
    public function test_new_offset_project_starts_at_prepress_with_display_and_history(): void {
        $actor = User::create(['id' => 'designer-2', 'name' => 'Designer', 'email' => 'designer2@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'offset', 'convertingRoute' => '', 'pic' => 'A', 'projectDate' => '2026-12-27', 'deadline' => '2027-01-02', 'drawingLink' => '', 'mainData' => []], $actor);
        $this->assertSame('offset-prepress', $project->workflow->stage);
        $this->assertSame('Waiting for Prepress', $project->workflow->display_status);
        $this->assertSame(62, $project->workflow->display_progress);
        $this->assertCount(2, $project->history);
    }
    public function test_standalone_requirement_creates_single_project_and_preserves_requirement(): void {
        $actor = User::create(['id' => 'designer-8', 'name' => 'Designer', 'email' => 'designer8@example.test', 'role' => 'Designer', 'status' => 'Active']);
        $detail = ['status' => 'received', 'requirementType' => 'Die', 'requestedBy' => 'D', 'supplier' => 'Vendor', 'orderDate' => '2026-12-01', 'expectedDate' => '2026-12-20', 'arrivalDate' => '2026-12-21', 'invoiceNumber' => 'INV', 'price' => '1000', 'remark' => 'Ready'];
        $project = app(ProjectService::class)->createStandalone('tooling', ['customer' => 'Customer', 'product' => 'Box', 'partNo' => 'P-1', 'material' => 'B', 'priority' => 'High', 'pic' => 'D', 'projectDate' => '2026-12-27', 'deadline' => '2027-01-02', 'description' => 'Note', 'requirement' => $detail], true, $actor);
        $this->assertStringStartsWith('standalone-tooling-', $project->id);
        $this->assertSame('material-request', $project->workflow->stage);
        $this->assertSame('tooling', $project->requirement_branch);
        $this->assertCount(2, $project->history);
        $this->assertDatabaseHas('requirements', ['project_id' => $project->id, 'kind' => 'tooling', 'sequence' => 1, 'continued' => true]);
    }
}
