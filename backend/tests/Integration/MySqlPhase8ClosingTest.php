<?php
namespace Tests\Integration;

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MySqlPhase8ClosingTest extends TestCase {
    public function test_http_incoming_converting_to_closing_end_to_end(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        try {
            Storage::fake('private');
            $admin = User::create(['id' => 'phase8-e2e-admin', 'name' => 'Admin', 'email' => 'phase8-e2e@example.test', 'role' => 'Superadmin', 'status' => 'Active']);
            $this->actingAs($admin, 'sanctum');
            $project = $this->postJson('/api/v1/projects', ['entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design',
                'mainData' => ['custName' => 'E2E Customer', 'partNo' => 'PN-E2E', 'component' => 'E2E Box']])->assertCreated()->json('data.project');
            $id = $project['id'];
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'preparation', 'lockVersion' => 0,
                'values' => ['route' => 'by_design', 'materialRequested' => true]])->assertOk()->json('data.project');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'submit_drawing', 'lockVersion' => 1,
                'values' => ['drawingLink' => 'https://example.test/drawing.pdf']])->assertOk()->json('data.project');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'review_advance', 'lockVersion' => 2,
                'values' => ['pic' => 'Admin']])->assertOk()->json('data.project');
            $project = $this->post("/api/v1/projects/$id/drawing", ['lockVersion' => 3,
                'designFile' => UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.7 e2e')])->assertOk()->json('data.project');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'save_material_request', 'lockVersion' => 4,
                'values' => ['detail' => ['miNumber' => 'MI-E2E', 'status' => 'released', 'requestedBy' => 'Admin',
                    'requestDate' => '2026-12-29', 'material' => 'Board', 'quantity' => '1', 'unit' => 'sheet'], 'continueWorkflow' => true]])->assertOk()->json('data.project');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'complete_sample_progress', 'lockVersion' => 5,
                'values' => ['sample' => ['pic' => 'Admin', 'sampleNumber' => 'SMP-E2E', 'notes' => 'Finished']]])->assertOk()->json('data.project');
            $this->assertSame('quality-control', $project['stage']);
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'qc_advance', 'lockVersion' => 6, 'values' => []])->assertOk()->json('data.project');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'sample_submit', 'lockVersion' => 7,
                'values' => ['submittedDate' => '2026-12-28']])->assertOk()->json('data.project');
            $values = ['report' => ['iibPartCode' => 'IIB', 'numberFa' => 'FA-E2E', 'submissionDate' => '2026-12-28',
                'submissionStatus' => 'Submitted', 'pic' => 'Admin', 'returnStatus' => 'Returned', 'returnDate' => '2026-12-29',
                'picCustomer' => '', 'notes' => 'Ready'], 'files' => [['id' => 'fa-e2e', 'uploadIndex' => 0]]];
            $this->post("/api/v1/projects/$id/actions", ['action' => 'fa_save', 'lockVersion' => 8,
                'values' => json_encode($values), 'faFiles' => [UploadedFile::fake()->createWithContent('fa-e2e.pdf', '%PDF-1.7 e2e')]])->assertOk();
            $project = $this->getJson("/api/v1/projects/$id")->assertOk()->json('data.project');
            $this->assertSame('sample-completed', $project['stage']);
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'sample_decision', 'lockVersion' => 9,
                'values' => ['decision' => 'approve', 'pic' => 'Admin', 'notes' => 'Approved']])->assertOk()->json('data.project');
            $this->assertSame('completed', $project['stage']);
            $this->assertSame('SMP-E2E', $project['sampleProgress'][0]['sampleNumber']);
            $this->assertDatabaseHas('fa_reports', ['project_id' => $id, 'return_status' => 'Returned']);
            $this->assertDatabaseHas('process_history', ['project_id' => $id, 'process' => 'fa_files_uploaded', 'actor_user_id' => $admin->id]);
            $this->assertDatabaseHas('process_history', ['project_id' => $id, 'process' => 'sample_decision', 'status' => 'approve']);
        } finally { DB::rollBack(); }
    }
    public function test_http_offset_to_closing_parallel_gate_and_versions_with_runtime_account(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        DB::beginTransaction();
        try {
            Storage::fake('private');
            $designer = User::create(['id' => 'phase8-mysql-designer', 'name' => 'Designer', 'email' => 'phase8-designer@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $qc = User::create(['id' => 'phase8-mysql-qc', 'name' => 'QC', 'email' => 'phase8-qc@example.test', 'role' => 'QC', 'status' => 'Active']);
            $this->actingAs($designer, 'web');
            $project = $this->postJson('/api/v1/projects', ['entryType' => 'new', 'preparationType' => 'offset',
                'mainData' => ['custName' => 'Closing Probe', 'partNo' => 'PN-CLOSING', 'boardQua' => 'Board']])->assertCreated()->json('data.project');
            $id = $project['id'];
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'offset_plan_submit', 'lockVersion' => 0,
                'values' => ['rows' => [], 'remark' => 'Material only']])->assertOk()->json('data.project');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'offset_material', 'lockVersion' => 1,
                'values' => ['saveAction' => 'continue', 'detail' => ['status' => 'released', 'requestDate' => '2026-12-28',
                    'quantity' => '3', 'unit' => 'sheet', 'remark' => 'Released']]])->assertOk()->json('data.project');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'offset_prepress', 'lockVersion' => 2,
                'values' => ['saveAction' => 'continue', 'detail' => ['proofColor' => 'Ready', 'plot' => 'Ready', 'plate' => 'Ready', 'ink' => 'Ready', 'remark' => 'Ready']]])->assertOk()->json('data.project');
            $project = $this->post("/api/v1/projects/$id/drawing", ['lockVersion' => 3,
                'designFile' => UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.7 offset e2e')])->assertOk()->json('data.project');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'offset_printing', 'lockVersion' => 4,
                'values' => ['complete' => true, 'notes' => 'Finished', 'statuses' => ['printing' => 'Done', 'glue' => 'Done',
                    'finishing' => 'Done', 'diecut' => 'Done']]])->assertOk()->json('data.project');
            $this->assertSame('quality-control', $project['stage']);
            $this->postJson("/api/v1/projects/$id/actions", ['action' => 'qc_advance', 'lockVersion' => 5, 'values' => []])->assertForbidden();
            $this->actingAs($qc, 'sanctum');
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'qc_advance', 'lockVersion' => 5, 'values' => []])->assertOk()->json('data.project');
            $this->assertSame('fa-report', $project['stage']);
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'sample_submit', 'lockVersion' => 6,
                'values' => ['submittedDate' => '2026-12-28']])->assertOk()->json('data.project');
            $this->assertSame('fa-report', $project['stage']);
            $values = ['report' => ['iibPartCode' => 'IIB', 'numberFa' => 'FA-1', 'submissionDate' => '2026-12-28',
                'submissionStatus' => 'Submitted', 'pic' => 'QC', 'returnStatus' => 'Not return', 'returnDate' => null,
                'picCustomer' => '', 'notes' => 'Ready'], 'files' => [['id' => 'file-1', 'uploadIndex' => 0]]];
            $this->post("/api/v1/projects/$id/actions", ['action' => 'fa_save', 'lockVersion' => 7,
                'values' => json_encode($values), 'faFiles' => [UploadedFile::fake()->createWithContent('fa.pdf', '%PDF-1.7 test')]])
                ->assertOk();
            $project = $this->getJson("/api/v1/projects/$id")->assertOk()->json('data.project');
            $this->assertSame('sample-completed', $project['stage']);
            $assetId = $project['faReport']['attachments'][0]['assetId'];
            $this->get("/api/v1/projects/$id/fa-files/$assetId")->assertOk();
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'sample_decision', 'lockVersion' => 8,
                'values' => ['decision' => 'approve', 'pic' => 'QC', 'notes' => 'Approved']])->assertOk()->json('data.project');
            $this->assertSame('completed', $project['stage']);
            $this->assertDatabaseHas('fa_report_versions', ['project_id' => $id, 'revision_no' => 1]);
        } finally { DB::rollBack(); }
    }
}
