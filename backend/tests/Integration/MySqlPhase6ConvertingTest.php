<?php
namespace Tests\Integration;

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MySqlPhase6ConvertingTest extends TestCase {
    public function test_runtime_production_requires_both_branches_and_drawing(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        DB::beginTransaction();
        try {
            Storage::fake('private');
            $actor = User::create(['id' => 'phase6-production-gate', 'name' => 'Designer', 'email' => 'phase6-production-gate@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $this->actingAs($actor, 'web');
            $project = $this->postJson('/api/v1/projects', ['entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_production',
                'mainData' => ['custName' => 'Production Gate', 'partNo' => 'PN-PRODUCTION', 'component' => 'Box']])->assertCreated()->json('data.project');
            $id = $project['id'];
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'preparation', 'lockVersion' => 0,
                'values' => ['route' => 'by_production', 'preparationOrders' => [], 'materialRequested' => false]])->assertOk()->json('data.project');
            $this->assertEqualsCanonicalizing(['tooling','rubber'], $project['workflow']['preparationOrders']);
            $this->postJson("/api/v1/projects/$id/actions", ['action' => 'submit_drawing', 'lockVersion' => 1,
                'values' => ['drawingLink' => 'https://example.test/link.pdf']])->assertOk();
            $this->postJson("/api/v1/projects/$id/actions", ['action' => 'review_advance', 'lockVersion' => 2,
                'values' => []])->assertOk();
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'save_material_request', 'lockVersion' => 3,
                'values' => ['detail' => ['miNumber' => 'MI-PROD', 'status' => 'released', 'requestedBy' => 'Designer',
                    'requestDate' => '2026-12-30', 'material' => 'Board', 'quantity' => '1', 'unit' => 'sheet'], 'continueWorkflow' => true]])->assertOk()->json('data.project');
            $this->assertSame('converting-production', $project['stage']);
            $project = $this->post("/api/v1/projects/$id/drawing", ['lockVersion' => 4,
                'designFile' => UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.7 production')])->assertOk()->json('data.project');
            $this->assertSame('converting-production', $project['stage']);
            foreach (['tooling', 'rubber'] as $index => $kind) {
                $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'save_requirement', 'lockVersion' => 5 + $index,
                    'values' => ['kind' => $kind, 'detail' => ['status' => 'ready', 'requirementType' => ucfirst($kind),
                        'requestedBy' => 'Designer', 'remark' => ''], 'continueWorkflow' => true]])->assertOk()->json('data.project');
                $this->assertSame($kind === 'rubber' ? 'sample-progress' : 'converting-production', $project['stage']);
            }
            $this->assertSame(2, DB::table('requirements')->where('project_id', $id)->where('continued', true)->count());
        } finally { DB::rollBack(); }
    }
    public function test_runtime_converting_parallel_gate_and_sample_handoff(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        DB::beginTransaction();
        try {
            Storage::fake('private');
            $admin = User::create(['id' => 'phase6-mysql-probe', 'name' => 'Probe Admin', 'email' => 'phase6-mysql-probe@example.test', 'role' => 'Superadmin', 'status' => 'Active']);
            $this->actingAs($admin, 'web');
            $project = $this->postJson('/api/v1/projects', ['entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design',
                'mainData' => ['custName' => 'Probe Customer', 'partNo' => 'PN-PROBE', 'component' => 'Probe Box']])->assertCreated()->json('data.project');
            $id = $project['id'];
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'preparation', 'lockVersion' => 0,
                'values' => ['route' => 'by_design', 'materialRequested' => true]])->assertOk()->json('data.project');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'submit_drawing', 'lockVersion' => 1,
                'values' => ['drawingLink' => 'https://example.test/drawing.pdf']])->assertOk()->json('data.project');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'review_advance', 'lockVersion' => 2,
                'values' => ['pic' => 'Probe Admin']])->assertOk()->json('data.project');
            $this->assertSame('converting-design', $project['stage']);
            $project = $this->post("/api/v1/projects/$id/drawing", ['lockVersion' => 3,
                'designFile' => UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.7 probe')])->assertOk()->json('data.project');
            $mi = ['miNumber' => 'MI-PROBE', 'status' => 'released', 'requestedBy' => 'Probe Admin', 'requestDate' => '2026-12-29', 'material' => 'Board', 'quantity' => '1', 'unit' => 'sheet'];
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'save_material_request', 'lockVersion' => 4,
                'values' => ['detail' => $mi, 'continueWorkflow' => true]])->assertOk()->json('data.project');
            $this->assertSame('sample-progress', $project['stage']);
            $this->assertSame('MI-PROBE', $project['materialRequests'][0]['miNumber']);
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'complete_sample_progress', 'lockVersion' => 5,
                'values' => ['sample' => ['pic' => 'Probe Admin', 'sampleNumber' => 'SMP-PROBE', 'notes' => 'Finished']]])->assertOk()->json('data.project');
            $this->assertSame('quality-control', $project['stage']);
            $this->assertSame('SMP-PROBE', $project['sampleProgress'][0]['sampleNumber']);
            $this->assertDatabaseHas('sample_progress', ['project_id' => $id, 'sample_number' => 'SMP-PROBE']);
        } finally { DB::rollBack(); }
    }
}
