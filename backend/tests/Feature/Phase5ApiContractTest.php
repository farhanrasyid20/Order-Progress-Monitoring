<?php
namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class Phase5ApiContractTest extends TestCase {
    use RefreshDatabase;

    private function user(string $role): User {
        return User::create(['id' => strtolower($role).'-api', 'name' => $role, 'email' => strtolower($role).'@example.test', 'role' => $role, 'status' => 'Active']);
    }
    private function loginAs(User $user): void {
        $this->app['auth']->forgetGuards();
        $this->actingAs($user, 'web');
    }

    public function test_project_api_authorization_version_and_server_display(): void {
        $designer = $this->user('Designer');
        $intern = $this->user('Intern');
        $input = ['entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'mainData' => ['custName' => 'Acme', 'partNo' => 'PN-ACME', 'component' => 'Carton']];
        $this->loginAs($designer);
        $project = $this->postJson('/api/v1/projects', $input)->assertCreated()->json('data.project');
        $this->assertSame('order', $project['stage']);
        $this->assertSame('New', $project['status']);
        $this->assertSame(0, $project['lockVersion']);
        $id = $project['id'];
        $this->postJson("/api/v1/projects/$id/actions", ['action' => 'preparation', 'lockVersion' => 0, 'values' => ['route' => 'by_design', 'materialRequested' => false]])
            ->assertOk()->assertJsonPath('data.project.stage', 'design-progress')->assertJsonPath('data.project.status', 'In Progress');
        $this->postJson("/api/v1/projects/$id/actions", ['action' => 'submit_drawing', 'lockVersion' => 0, 'values' => ['drawingLink' => 'https://example.test/drawing.pdf']])->assertStatus(409);
        $this->assertDatabaseHas('project_workflows', ['project_id' => $id, 'stage' => 'design-progress']);
        $this->assertSame(1, DB::table('audit_events')->where('project_id', $id)->where('action', 'preparation')->count());
        $this->loginAs($intern);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonPath('data.projects.0.id', $id);
        $this->postJson('/api/v1/projects', $input)->assertForbidden();
        $this->postJson("/api/v1/projects/$id/actions", ['action' => 'cancel', 'lockVersion' => 1, 'values' => ['reason' => 'stop']])->assertForbidden();
    }

    public function test_issue_api_requires_superadmin_and_keeps_history(): void {
        $designer = $this->user('Designer');
        $admin = $this->user('Superadmin');
        $this->loginAs($designer);
        $project = $this->postJson('/api/v1/projects', ['entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'mainData' => ['custName' => 'Acme', 'partNo' => 'PN-ACME', 'component' => 'Carton']])->assertCreated()->json('data.project');
        $values = ['incomingDesignId' => $project['id'], 'dateFound' => '2026-12-27', 'errorDescription' => 'Mismatch', 'preparedBy' => 'Designer', 'foundBy' => 'QC', 'action' => 'Correct', 'status' => 'Open'];
        $this->postJson('/api/v1/issues', $values)->assertForbidden();
        $this->loginAs($admin);
        $issue = $this->postJson('/api/v1/issues', $values)->assertCreated()->json('data.issue');
        $this->assertSame($project['no'], $issue['projectCode']);
        $this->assertCount(1, $issue['history']);
        $this->putJson('/api/v1/issues/'.$issue['id'], [...$values, 'status' => 'Closed', 'dateClosed' => '2026-12-28', 'expectedUpdatedAt' => $issue['updatedAt']])
            ->assertOk()->assertJsonPath('data.issue.status', 'Closed')->assertJsonCount(2, 'data.issue.history');
        $this->assertSame(2, DB::table('audit_events')->where('entity_type', 'issue')->count());
    }

    public function test_private_drawing_upload_replacement_authorization_and_refresh(): void {
        Storage::fake('private');
        $designer = $this->user('Designer');
        $qc = $this->user('QC');
        $this->loginAs($designer);
        $created = $this->post('/api/v1/projects', [
            'payload' => json_encode(['entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'mainData' => ['custName' => 'Acme', 'partNo' => 'PN-ACME', 'component' => 'Carton']]),
            'designFile' => UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.4 initial drawing'),
        ])->assertCreated()->json('data.project');
        $id = $created['id'];
        $this->assertSame(1, $created['lockVersion']);
        $firstAsset = $created['workflow']['drawingAssetId'];
        $this->assertNotEmpty($firstAsset);
        $this->assertSame('drawing_available', $created['workflow']['drawingStatus']);
        $this->assertSame($firstAsset, DB::table('project_workflows')->where('project_id', $id)->value('drawing_asset_id'));
        $this->assertDatabaseHas('process_history', ['project_id' => $id, 'drawing_asset_id' => $firstAsset]);
        $this->assertStringContainsString('/api/v1/projects/'.$id.'/drawing', $created['workflow']['drawingLink']);
        $firstKey = DB::table('file_assets')->where('id', $firstAsset)->value('storage_key');
        Storage::disk('private')->assertExists($firstKey);
        $this->get("/api/v1/projects/$id/drawing")->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->loginAs($qc);
        $this->get("/api/v1/projects/$id/drawing")->assertOk();
        $this->post("/api/v1/projects/$id/drawing", ['lockVersion' => 1, 'designFile' => UploadedFile::fake()->createWithContent('bad.txt', 'bad')])->assertForbidden();
        $this->loginAs($designer);
        $replaced = $this->post("/api/v1/projects/$id/drawing", [
            'lockVersion' => 1, 'designFile' => UploadedFile::fake()->createWithContent('revised.pdf', '%PDF-1.4 revised drawing'),
        ])->assertOk()->json('data.project');
        $secondAsset = $replaced['workflow']['drawingAssetId'];
        $this->assertNotSame($firstAsset, $secondAsset);
        $this->assertSame(2, $replaced['lockVersion']);
        Storage::disk('private')->assertExists($firstKey);
        Storage::disk('private')->assertExists(DB::table('file_assets')->where('id', $secondAsset)->value('storage_key'));
        $this->assertDatabaseHas('process_history', ['project_id' => $id, 'drawing_asset_id' => $secondAsset]);
        $this->get("/api/v1/projects/$id/drawings/$firstAsset")->assertOk();
        $this->get("/api/v1/projects/$id/drawings/other-asset")->assertNotFound();
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonPath('data.projects.0.workflow.drawingAssetId', $secondAsset);
        $this->post("/api/v1/projects/$id/drawing", ['lockVersion' => 1, 'designFile' => UploadedFile::fake()->createWithContent('stale.pdf', 'stale')])->assertStatus(409);
        $this->assertSame(2, DB::table('file_assets')->count());
        $edited = $this->post("/api/v1/projects/$id/actions", [
            'action' => 'edit', 'lockVersion' => 2,
            'values' => json_encode(['mainData' => ['custName' => 'Updated Customer', 'component' => 'Carton'], 'preparationType' => 'converting', 'pic' => 'Designer']),
            'designFile' => UploadedFile::fake()->createWithContent('final.pdf', '%PDF-1.4 final drawing'),
        ])->assertOk()->json('data.project');
        $this->assertSame('Updated Customer', $edited['customer']);
        $this->assertSame('final.pdf', $edited['workflow']['drawingFileName']);
        $this->assertSame(4, $edited['lockVersion']);
        $this->assertSame(3, DB::table('file_assets')->count());
    }
}
