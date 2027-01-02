<?php
namespace Tests\Integration;

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MySqlPhase5ApiTest extends TestCase {
    public function test_runtime_project_issue_and_private_drawing_api_transaction(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        Storage::fake('private');
        DB::beginTransaction();
        try {
            $admin = User::create(['id' => 'phase5-api-probe', 'name' => 'Probe Admin', 'email' => 'phase5-api-probe@example.test', 'role' => 'Superadmin', 'status' => 'Active']);
            $this->actingAs($admin, 'web');
            $project = $this->postJson('/api/v1/projects', [
                'entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design',
                'mainData' => ['custName' => 'Probe Customer', 'partNo' => 'PN-PROBE', 'component' => 'Probe Box'],
            ])->assertCreated()->json('data.project');
            $id = $project['id'];
            $this->postJson("/api/v1/projects/$id/actions", ['action' => 'preparation', 'lockVersion' => 0, 'values' => ['route' => 'by_design', 'materialRequested' => false]])
                ->assertOk()->assertJsonPath('data.project.stage', 'design-progress');
            $uploaded = $this->post("/api/v1/projects/$id/drawing", [
                'lockVersion' => 1, 'designFile' => UploadedFile::fake()->createWithContent('probe.pdf', '%PDF-1.4 mysql api'),
            ])->assertOk()->json('data.project');
            $this->assertNotEmpty($uploaded['workflow']['drawingAssetId']);
            $this->get("/api/v1/projects/$id/drawing")->assertOk();
            $this->postJson('/api/v1/issues', [
                'incomingDesignId' => $id, 'dateFound' => '2026-12-28',
                'errorDescription' => 'Probe issue', 'preparedBy' => 'Probe Admin',
                'foundBy' => 'QC', 'action' => 'Correct', 'status' => 'Open',
            ])->assertCreated()->assertJsonPath('data.issue.projectCode', $project['no']);
            $this->assertDatabaseHas('file_assets', ['id' => $uploaded['workflow']['drawingAssetId'], 'source_kind' => 'drawing']);
            $this->assertDatabaseHas('audit_events', ['project_id' => $id, 'action' => 'drawing_uploaded']);
        } finally { DB::rollBack(); }
    }
}
