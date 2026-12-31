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

class Phase9AttachmentTest extends TestCase {
    use RefreshDatabase;
    private function user(string $role): User { return User::create(['id' => strtolower($role).'-p9', 'name' => $role, 'email' => strtolower($role).'@p9.test', 'role' => $role, 'status' => 'Active']); }
    private function qcProject(User $actor) {
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting',
            'convertingRoute' => 'by_design', 'pic' => 'Designer', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
            'mainData' => ['custName' => 'Customer', 'component' => 'Box', 'boardQua' => 'Board']], $actor);
        $project->workflow->stage = 'quality-control'; $project->workflow->save();
        return $project;
    }
    private function report(string $status = 'Returned'): array { return ['iibPartCode' => '', 'numberFa' => 'FA-9', 'submissionDate' => '2026-12-28',
        'submissionStatus' => 'Submitted', 'pic' => 'QC', 'returnStatus' => $status, 'returnDate' => $status === 'Returned' ? '2026-12-29' : null, 'picCustomer' => '', 'notes' => '']; }
    public function test_fa_replace_all_keeps_historical_file_downloadable_and_blocks_invalid_content(): void {
        Storage::fake('private'); $designer = $this->user('Designer'); $qc = $this->user('QC'); $project = $this->qcProject($designer);
        $project = app(ProjectActionService::class)->act($project->id, $qc, 0, 'qc_advance', [], app(AuditWriter::class));
        $this->actingAs($qc, 'sanctum'); $url = '/api/v1/projects/'.$project->id.'/actions';
        $initial = $this->post($url, ['action' => 'fa_save', 'lockVersion' => 1,
            'values' => json_encode(['report' => $this->report('Pending'), 'files' => [['id' => 'old', 'uploadIndex' => 0], ['id' => 'text', 'uploadIndex' => 1]]]),
            'faFiles' => [UploadedFile::fake()->createWithContent('old.pdf', '%PDF-1.7 old'),
                UploadedFile::fake()->createWithContent('notes.txt', 'Plain notes')]])->assertOk()->json('data.project');
        $this->assertCount(2, $initial['faReport']['attachments']);
        $oldId = $initial['faReport']['attachments'][0]['assetId'];
        $textId = $initial['faReport']['attachments'][1]['assetId'];
        $this->post($url, ['action' => 'fa_save', 'lockVersion' => 2,
            'values' => json_encode(['report' => $this->report('Pending'), 'files' => [['id' => 'bad', 'uploadIndex' => 0]]]),
            'faFiles' => [UploadedFile::fake()->createWithContent('bad.exe', 'MZ executable')]])->assertUnprocessable();
        $next = $this->post($url, ['action' => 'fa_save', 'lockVersion' => 2,
            'values' => json_encode(['report' => $this->report('Pending'), 'files' => [['id' => 'new', 'uploadIndex' => 0]]]),
            'faFiles' => [UploadedFile::fake()->createWithContent('new.pdf', '%PDF-1.7 new')]])->assertOk()->json('data.project');
        $this->assertCount(1, $next['faReport']['attachments']);
        $this->assertSame('new.pdf', $next['faReport']['attachments'][0]['name']);
        $this->assertSame(2, DB::table('fa_report_versions')->where('project_id', $project->id)->count());
        $this->assertSame(hash('sha256', '%PDF-1.7 old'), DB::table('file_assets')->where('id', $oldId)->value('sha256'));
        $versions = $this->getJson('/api/v1/projects/'.$project->id.'/fa-versions')->assertOk()->json('data.versions');
        $this->assertSame(['old.pdf','new.pdf'], array_map(fn ($version) => $version['files'][0]['name'], $versions));
        $this->get('/api/v1/projects/'.$project->id.'/fa-files/'.$oldId)->assertOk();
        $this->get('/api/v1/projects/'.$project->id.'/fa-files/'.$oldId.'?preview=1')->assertOk()
            ->assertHeader('Content-Disposition', 'inline; filename=old.pdf');
        $this->get('/api/v1/projects/'.$project->id.'/fa-files/'.$textId.'?preview=1')->assertOk()
            ->assertHeader('Content-Disposition', 'attachment; filename=notes.txt');
    }
    public function test_archived_sample_file_is_private_single_and_persists_after_refresh(): void {
        Storage::fake('private'); $designer = $this->user('Designer'); $qc = $this->user('QC'); $project = $this->qcProject($designer);
        $project = app(ProjectActionService::class)->act($project->id, $qc, 0, 'qc_advance', [], app(AuditWriter::class));
        $file = app(\App\Services\DrawingAssetService::class)->store(UploadedFile::fake()->createWithContent('fa.pdf', '%PDF-1.7 report'), $qc, 'fa');
        $project = app(ProjectActionService::class)->act($project->id, $qc, 1, 'fa_save', ['report' => $this->report(),
            'files' => [['id' => 'fa', 'assetId' => $file->id]], '_newAssetIds' => [$file->id]], app(AuditWriter::class));
        $project = app(ProjectActionService::class)->act($project->id, $qc, 2, 'sample_submit', ['submittedDate' => '2026-12-28'], app(AuditWriter::class));
        $project = app(ProjectActionService::class)->act($project->id, $qc, 3, 'sample_decision', ['decision' => 'approve', 'pic' => 'QC', 'notes' => 'Approved'], app(AuditWriter::class));
        $this->actingAs($qc, 'sanctum');
        $this->post('/api/v1/projects/'.$project->id.'/sample-file', ['lockVersion' => 4,
            'sampleFile' => UploadedFile::fake()->createWithContent('sample.pdf', '%PDF-1.7 sample')])->assertForbidden();
        $this->actingAs($designer, 'sanctum');
        $this->post('/api/v1/projects/'.$project->id.'/sample-file', ['lockVersion' => 4,
            'sampleFile' => UploadedFile::fake()->create('oversized.pdf', 1025)])->assertUnprocessable();
        $saved = $this->post('/api/v1/projects/'.$project->id.'/sample-file', ['lockVersion' => 4,
            'sampleFile' => UploadedFile::fake()->createWithContent('sample.pdf', '%PDF-1.7 sample')])->assertOk()->json('data.project');
        $this->assertSame('sample.pdf', $saved['sampleAttachment']['name']);
        $this->get('/api/v1/projects/'.$project->id.'/sample-file')->assertOk();
        $this->get('/api/v1/projects/'.$project->id.'/sample-file?preview=1')->assertOk()
            ->assertHeader('Content-Disposition', 'inline; filename=sample.pdf');
        $this->assertSame('sample.pdf', $this->getJson('/api/v1/projects/'.$project->id)->assertOk()->json('data.project.sampleAttachment.name'));
        $this->post('/api/v1/projects/'.$project->id.'/sample-file', ['lockVersion' => 5,
            'sampleFile' => UploadedFile::fake()->createWithContent('again.pdf', '%PDF-1.7 again')])->assertUnprocessable();
    }
    public function test_orphan_cleanup_is_dry_run_by_default_and_keeps_registered_assets(): void {
        Storage::fake('private');
        $registered = 'fa/11111111-1111-4111-8111-111111111111';
        $orphan = 'fa/22222222-2222-4222-8222-222222222222';
        Storage::disk('private')->put($registered, 'saved');
        Storage::disk('private')->put($orphan, 'orphan');
        touch(Storage::disk('private')->path($registered), time() - 60 * 60 * 72);
        touch(Storage::disk('private')->path($orphan), time() - 60 * 60 * 72);
        \App\Models\FileAsset::create(['id' => 'registered-asset', 'storage_disk' => 'private', 'storage_key' => $registered,
            'original_name' => 'saved.pdf', 'size_bytes' => 5, 'mime_type' => 'application/pdf', 'sha256' => hash('sha256', 'saved'),
            'uploaded_at' => now(), 'uploaded_by_name' => 'Test', 'source_kind' => 'fa']);
        $this->artisan('attachments:prune-orphans')->assertExitCode(0);
        $this->assertTrue(Storage::disk('private')->exists($orphan));
        $this->artisan('attachments:prune-orphans', ['--apply' => true])->assertExitCode(0);
        $this->assertFalse(Storage::disk('private')->exists($orphan));
        $this->assertTrue(Storage::disk('private')->exists($registered));
    }
}
