<?php
namespace Tests\Integration;

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MySqlPhase7OffsetTest extends TestCase {
    public function test_runtime_offset_branch_gate_and_qc_handoff_rollback(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        DB::beginTransaction();
        try {
            Storage::fake('private');
            $actor = User::create(['id' => 'phase7-mysql-probe', 'name' => 'Probe Designer', 'email' => 'phase7-mysql-probe@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $this->actingAs($actor, 'web');
            $project = $this->postJson('/api/v1/projects', ['entryType' => 'new', 'preparationType' => 'offset',
                'mainData' => ['custName' => 'Offset Probe', 'partNo' => 'PN-OFFSET', 'boardQua' => 'Board']])->assertCreated()->json('data.project');
            $id = $project['id'];
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'offset_plan_submit', 'lockVersion' => 0,
                'values' => ['rows' => [], 'remark' => 'Material only']])->assertOk()->json('data.project');
            $this->assertSame('offset-material-request', $project['stage']);
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'offset_material', 'lockVersion' => 1,
                'values' => ['saveAction' => 'continue', 'detail' => ['status' => 'released', 'requestDate' => '2026-12-28',
                    'quantity' => '3', 'unit' => 'sheet', 'remark' => 'Released']]])->assertOk()->json('data.project');
            $this->assertSame('offset-material-request', $project['stage']);
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'offset_prepress', 'lockVersion' => 2,
                'values' => ['saveAction' => 'continue', 'detail' => ['idPlate' => '', 'plateType' => '', 'fgQuantity' => '',
                    'proofColor' => 'Ready', 'plot' => 'Ready', 'plate' => 'Ready', 'ink' => 'Ready', 'remark' => 'Ready']]])->assertOk()->json('data.project');
            $this->assertSame('offset-material-request', $project['stage']);
            $project = $this->post("/api/v1/projects/$id/drawing", ['lockVersion' => 3,
                'designFile' => UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.7 offset')])->assertOk()->json('data.project');
            $this->assertSame('offset-press', $project['stage']);
            $this->postJson("/api/v1/projects/$id/actions", ['action' => 'offset_printing', 'lockVersion' => 4,
                'values' => ['complete' => true, 'notes' => 'Incomplete', 'statuses' => ['printing' => 'Done', 'glue' => 'Waiting',
                    'finishing' => 'Done', 'diecut' => 'Done']]])->assertUnprocessable();
            $project = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'offset_printing', 'lockVersion' => 4,
                'values' => ['complete' => true, 'notes' => 'Finished', 'statuses' => ['printing' => 'Done', 'glue' => 'Done',
                    'finishing' => 'Done', 'diecut' => 'Done']]])->assertOk()->json('data.project');
            $this->assertSame('quality-control', $project['stage']);
            $this->postJson("/api/v1/projects/$id/actions", ['action' => 'cancel', 'lockVersion' => 5,
                'values' => ['reason' => 'Invalid']])->assertUnprocessable();
            $this->post("/api/v1/projects/$id/drawing", ['lockVersion' => 5,
                'designFile' => UploadedFile::fake()->create('qc-drawing.pdf', 1)])->assertUnprocessable();
            $this->assertDatabaseHas('offset_printing', ['project_id' => $id, 'printing_status' => 'Done']);
            $manual = $this->postJson('/api/v1/offset/manual-tooling', ['mcNo' => 'MANUAL-1', 'status' => 'ready',
                'grammage' => '230 gsm', 'priority' => 'Medium', 'machine' => 'Auto Haido', 'customer' => 'Manual',
                'remark' => 'Projectless'])->assertCreated()->json('data.record');
            $this->assertSame('MANUAL-1', $manual['mcNo']);
            $this->assertDatabaseHas('offset_tooling_records', ['id' => $manual['id'], 'project_id' => null]);
        } finally { DB::rollBack(); }
    }
}
