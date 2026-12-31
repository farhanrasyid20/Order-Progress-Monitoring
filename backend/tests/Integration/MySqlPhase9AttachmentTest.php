<?php
namespace Tests\Integration;

use App\Models\User;
use App\Services\ProjectService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MySqlPhase9AttachmentTest extends TestCase {
    private function decisionProject(User $actor) {
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting',
            'convertingRoute' => 'by_design', 'pic' => $actor->name, 'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
            'mainData' => ['custName' => 'Decision', 'component' => 'Box', 'boardQua' => 'Board']], $actor);
        $project->workflow->stage = 'sample-completed'; $project->workflow->save();
        return $project;
    }
    public function test_runtime_private_sample_file_and_pointer_foreign_key(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        DB::beginTransaction();
        try {
            Storage::fake('private');
            $actor = User::create(['id' => 'phase9-mysql-admin', 'name' => 'Admin', 'email' => 'phase9-admin@example.test', 'role' => 'Superadmin', 'status' => 'Active']);
            $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting',
                'convertingRoute' => 'by_design', 'pic' => 'Admin', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
                'mainData' => ['custName' => 'Probe', 'component' => 'Box', 'boardQua' => 'Board']], $actor);
            $project->workflow->stage = 'sample-completed'; $project->workflow->save();
            $project->lock_version = 8; $project->save();
            $this->actingAs($actor, 'sanctum');
            $result = $this->post('/api/v1/projects/'.$project->id.'/actions', ['action' => 'sample_decision', 'lockVersion' => '8',
                'values' => json_encode(['decision' => 'approve', 'pic' => 'Admin', 'notes' => 'Approved']),
                'sampleFile' => UploadedFile::fake()->createWithContent('sample.pdf', '%PDF-1.7 sample')])->assertOk()->json('data.project');
            $this->assertSame('completed', $result['stage']);
            $this->assertSame(9, $result['lockVersion']);
            $this->assertSame('sample.pdf', $result['sampleAttachment']['name']);
            $this->get('/api/v1/projects/'.$project->id.'/sample-file')->assertOk();
            $this->assertDatabaseHas('sample_files', ['project_id' => $project->id]);
            $this->assertNotNull(DB::table('projects')->where('id', $project->id)->value('active_sample_file_id'));
            $refreshed = $this->getJson('/api/v1/projects/'.$project->id)->assertOk()->json('data.project');
            $this->assertSame('sample.pdf', $refreshed['sampleAttachment']['name']);
            $this->assertSame('completed', $refreshed['stage']);
            $this->assertSame(1, DB::table('process_history')->where('project_id', $project->id)->where('process', 'sample_decision')->count());
            $this->assertSame(1, DB::table('process_history')->where('project_id', $project->id)->where('process', 'sample_attachment_uploaded')->count());
            $this->assertSame(1, DB::table('audit_events')->where('project_id', $project->id)->where('action', 'sample_decision')->count());
            $this->assertSame(1, DB::table('audit_events')->where('project_id', $project->id)->where('action', 'sample_attachment_uploaded')->count());
        } finally { DB::rollBack(); }
    }
    public function test_multipart_cancel_with_file_and_stale_version_is_atomic(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        try {
            Storage::fake('private');
            $actor = User::create(['id' => 'phase9-mysql-cancel-admin', 'name' => 'Admin', 'email' => 'phase9-cancel@example.test', 'role' => 'Superadmin', 'status' => 'Active']);
            $project = $this->decisionProject($actor);
            $this->actingAs($actor, 'sanctum');
            $url = '/api/v1/projects/'.$project->id.'/actions';
            $payload = ['action' => 'sample_decision', 'lockVersion' => '1',
                'values' => json_encode(['decision' => 'cancel', 'pic' => 'Admin', 'notes' => 'Rejected']),
                'sampleFile' => UploadedFile::fake()->createWithContent('sample.pdf', '%PDF-1.7 sample')];
            $this->post($url, $payload)->assertStatus(409);
            $this->assertSame(0, DB::table('sample_files')->where('project_id', $project->id)->count());
            $this->assertSame(0, DB::table('process_history')->where('project_id', $project->id)->where('process', 'sample_decision')->count());
            $this->assertSame(0, DB::table('audit_events')->where('project_id', $project->id)->where('action', 'sample_attachment_uploaded')->count());
            $this->assertCount(0, Storage::disk('private')->allFiles('sample'));
            $payload['lockVersion'] = '0';
            $payload['values'] = json_encode(['decision' => 'invalid', 'pic' => 'Admin', 'notes' => '']);
            $payload['sampleFile'] = UploadedFile::fake()->createWithContent('sample.pdf', '%PDF-1.7 sample');
            $this->post($url, $payload)->assertUnprocessable();
            $this->assertSame(0, DB::table('sample_files')->where('project_id', $project->id)->count());
            $this->assertCount(0, Storage::disk('private')->allFiles('sample'));
            $payload['values'] = json_encode(['decision' => 'cancel', 'pic' => 'Admin', 'notes' => 'Rejected']);
            $payload['lockVersion'] = '0';
            $payload['sampleFile'] = UploadedFile::fake()->createWithContent('sample.pdf', '%PDF-1.7 sample');
            $saved = $this->post($url, $payload)->assertOk()->json('data.project');
            $this->assertSame('cancelled', $saved['workflow']['currentStatus']);
            $this->assertSame(1, $saved['lockVersion']);
            $this->assertSame('sample.pdf', $saved['sampleAttachment']['name']);
            $this->assertDatabaseHas('process_history', ['project_id' => $project->id, 'process' => 'sample_decision', 'status' => 'cancel']);
            $this->assertDatabaseHas('audit_events', ['project_id' => $project->id, 'action' => 'sample_attachment_uploaded']);
            $this->assertSame('cancelled', $this->getJson('/api/v1/projects/'.$project->id)->assertOk()->json('data.project.workflow.currentStatus'));
        } finally { DB::rollBack(); }
    }
    public function test_approve_without_file_then_archived_upload_uses_one_version_each(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        try {
            Storage::fake('private');
            $actor = User::create(['id' => 'phase9-mysql-late-admin', 'name' => 'Admin', 'email' => 'phase9-late@example.test', 'role' => 'Superadmin', 'status' => 'Active']);
            $project = $this->decisionProject($actor);
            $this->actingAs($actor, 'sanctum');
            $saved = $this->postJson('/api/v1/projects/'.$project->id.'/actions', [
                'action' => 'sample_decision', 'lockVersion' => 0,
                'values' => ['decision' => 'approve', 'pic' => 'Admin', 'notes' => '']])->assertOk()->json('data.project');
            $this->assertSame('completed', $saved['stage']);
            $this->assertSame(1, $saved['lockVersion']);
            $this->assertArrayNotHasKey('sampleAttachment', $saved);
            $this->post('/api/v1/projects/'.$project->id.'/sample-file', ['lockVersion' => '0',
                'sampleFile' => UploadedFile::fake()->createWithContent('sample.pdf', '%PDF-1.7 sample')])->assertStatus(409);
            $uploaded = $this->post('/api/v1/projects/'.$project->id.'/sample-file', ['lockVersion' => '1',
                'sampleFile' => UploadedFile::fake()->createWithContent('sample.pdf', '%PDF-1.7 sample')])->assertOk()->json('data.project');
            $this->assertSame(2, $uploaded['lockVersion']);
            $this->assertSame('sample.pdf', $uploaded['sampleAttachment']['name']);
            $this->assertSame('sample.pdf', $this->getJson('/api/v1/projects/'.$project->id)->assertOk()->json('data.project.sampleAttachment.name'));
            $this->assertDatabaseHas('audit_events', ['project_id' => $project->id, 'action' => 'sample_decision']);
            $this->assertDatabaseHas('audit_events', ['project_id' => $project->id, 'action' => 'sample_attachment_uploaded']);
        } finally { DB::rollBack(); }
    }
    public function test_drawing_submit_replace_private_preview_and_version_history(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        try {
            Storage::fake('private');
            $designer = User::create(['id' => 'attachment-designer', 'name' => 'Designer', 'email' => 'attachment-designer@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $qc = User::create(['id' => 'attachment-qc', 'name' => 'QC', 'email' => 'attachment-qc@example.test', 'role' => 'QC', 'status' => 'Active']);
            $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting',
                'convertingRoute' => 'by_design', 'pic' => 'Designer', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
                'mainData' => ['custName' => 'Drawing', 'component' => 'Box', 'boardQua' => 'Board']], $designer);
            $project->workflow->stage = 'design-progress'; $project->workflow->save();
            $this->actingAs($designer, 'sanctum');
            $url = '/api/v1/projects/'.$project->id;
            $this->post($url.'/actions', ['action' => 'submit_drawing', 'lockVersion' => '1',
                'values' => json_encode(['pic' => 'Designer', 'notes' => 'Ready']),
                'designFile' => UploadedFile::fake()->createWithContent('stale.pdf', '%PDF-1.7 stale')])->assertStatus(409);
            $this->post($url.'/actions', ['action' => 'submit_drawing', 'lockVersion' => '0',
                'values' => json_encode(['pic' => 'Designer', 'notes' => 'Ready']),
                'designFile' => UploadedFile::fake()->createWithContent('empty.pdf', '')])->assertUnprocessable();
            $this->assertSame('design-progress', DB::table('project_workflows')->where('project_id', $project->id)->value('stage'));
            $this->assertCount(0, Storage::disk('private')->allFiles('drawings'));
            $submitted = $this->post($url.'/actions', ['action' => 'submit_drawing', 'lockVersion' => '0',
                'values' => json_encode(['pic' => 'Designer', 'notes' => 'Ready']),
                'designFile' => UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.7 original')])->assertOk()->json('data.project');
            $this->assertSame('review-approval', $submitted['stage']);
            $this->assertSame(1, $submitted['lockVersion']);
            $first = $submitted['workflow']['drawingAssetId'];
            $this->assertNotNull($first);
            $this->assertSame(1, DB::table('process_history')->where('project_id', $project->id)->where('process', 'drawing_uploaded')->count());
            $this->assertDatabaseHas('audit_events', ['project_id' => $project->id, 'action' => 'drawing_uploaded']);
            $versions = $this->getJson($url.'/drawing-versions')->assertOk()->json('data.versions');
            $this->assertCount(1, $versions);
            $this->assertSame(hash('sha256', '%PDF-1.7 original'), $versions[0]['sha256']);
            $this->get($url.'/drawing?preview=1')->assertOk()->assertHeader('Content-Type', 'application/pdf')
                ->assertHeader('Content-Disposition', 'inline; filename=drawing.pdf');
            $replaced = $this->post($url.'/drawing', ['lockVersion' => (string) $submitted['lockVersion'],
                'designFile' => UploadedFile::fake()->createWithContent('updated.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg=='))])->assertOk()->json('data.project');
            $this->assertNotSame($first, $replaced['workflow']['drawingAssetId']);
            $versions = $this->getJson($url.'/drawing-versions')->assertOk()->json('data.versions');
            $this->assertCount(2, $versions);
            $this->assertFalse($versions[0]['active']);
            $this->assertTrue($versions[1]['active']);
            $this->get($url.'/drawings/'.$first.'?preview=1')->assertOk()->assertHeader('Content-Type', 'application/pdf');
            $this->get($url.'/drawing?preview=1')->assertOk()->assertHeader('Content-Disposition', 'inline; filename=updated.png');
            $this->assertSame($replaced['workflow']['drawingAssetId'], $this->getJson($url)->assertOk()->json('data.project.workflow.drawingAssetId'));
            $advanced = $this->postJson($url.'/actions', ['action' => 'design_decision', 'lockVersion' => $replaced['lockVersion'],
                'values' => ['decision' => 'approve']])->assertOk()->json('data.project');
            $this->assertNotSame('review-approval', $advanced['stage']);
            $this->actingAs($qc, 'sanctum');
            $this->post($url.'/drawing', ['lockVersion' => (string) $advanced['lockVersion'],
                'designFile' => UploadedFile::fake()->createWithContent('denied.pdf', '%PDF-1.7 denied')])->assertForbidden();
            $this->assertCount(2, $this->getJson($url.'/drawing-versions')->assertOk()->json('data.versions'));
        } finally { DB::rollBack(); }
    }
}
