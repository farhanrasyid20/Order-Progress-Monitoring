<?php
namespace Tests\Feature;

use App\Models\User;
use App\Services\AuditWriter;
use App\Services\DrawingAssetService;
use App\Services\ProjectActionService;
use App\Services\ProjectPresenter;
use App\Services\ProjectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;
use Tests\Concerns\HasActiveDrawing;

class Phase8ClosingTest extends TestCase {
    use RefreshDatabase;
    use HasActiveDrawing;

    private function user(string $role): User {
        return User::create(['id' => strtolower($role).'-closing', 'name' => $role, 'email' => strtolower($role).'@closing.test', 'role' => $role, 'status' => 'Active']);
    }
    private function qcProject(User $actor) {
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting',
            'convertingRoute' => 'by_design', 'pic' => 'Designer', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
            'mainData' => ['custName' => 'Customer', 'component' => 'Box', 'boardQua' => 'Board']], $actor);
        $project->workflow->stage = 'quality-control'; $project->workflow->save();
        return $project->fresh(['workflow','mainData']);
    }
    private function file(User $actor) {
        Storage::fake('private');
        return app(DrawingAssetService::class)->store(UploadedFile::fake()->createWithContent('report.pdf', '%PDF-1.7 FA report'), $actor, 'fa');
    }
    private function report(string $status = 'Pending'): array {
        return ['iibPartCode' => 'IIB-1', 'numberFa' => 'FA-1', 'submissionDate' => '2026-12-28',
            'submissionStatus' => 'Submitted', 'pic' => 'QC', 'returnStatus' => $status,
            'returnDate' => $status === 'Returned' ? '2026-12-29' : null, 'picCustomer' => '', 'notes' => 'Checked'];
    }
    public function test_parallel_gate_versions_reactivation_and_history(): void {
        $designer = $this->user('Designer'); $qc = $this->user('QC'); $project = $this->qcProject($designer);
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class); $file = $this->file($qc);
        $project = $service->act($project->id, $qc, 0, 'qc_advance', [], $audit);
        $this->assertSame('fa-report', $project->workflow->stage);
        $project = $service->act($project->id, $qc, 1, 'sample_submit', ['submittedDate' => '2026-12-28'], $audit);
        $this->assertSame('fa-report', $project->workflow->stage);
        $values = ['report' => $this->report(), 'files' => [['id' => 'file-1', 'assetId' => $file->id]], '_newAssetIds' => [$file->id]];
        $project = $service->act($project->id, $qc, 2, 'fa_save', $values, $audit);
        $this->assertSame('fa-report', $project->workflow->stage);
        $this->assertSame(1, DB::table('fa_report_versions')->where('project_id', $project->id)->count());
        $project = $service->act($project->id, $qc, 3, 'fa_save', $values, $audit);
        $this->assertSame(3, $project->lock_version);
        $values['report'] = $this->report('Not return');
        $project = $service->act($project->id, $qc, 3, 'fa_save', $values, $audit);
        $this->assertSame('sample-completed', $project->workflow->stage);
        $project = $service->act($project->id, $qc, 4, 'sample_decision', ['decision' => 'approve', 'pic' => 'QC', 'notes' => 'Approved'], $audit);
        $this->assertSame('completed', $project->workflow->stage);
        $project = $service->act($project->id, $qc, 5, 'fa_reactivate', [], $audit);
        $this->assertTrue((bool) $project->workflow->fa_update_only);
        $values['report'] = $this->report('Returned');
        $project = $service->act($project->id, $qc, 6, 'fa_save', $values, $audit);
        $this->assertSame('completed', $project->workflow->stage);
        $this->assertSame(3, DB::table('fa_report_versions')->where('project_id', $project->id)->count());
        $this->assertSame(3, DB::table('fa_report_files')->count());
        $this->assertCount(1, app(ProjectPresenter::class)->order($project)['sampleSubmissions']);
        $this->assertDatabaseHas('process_history', ['project_id' => $project->id, 'process' => 'fa_report_reactivated']);
    }
    public function test_qc_revision_reopens_sample_without_losing_record_and_stale_write_fails(): void {
        $designer = $this->user('Designer'); $qc = $this->user('QC'); $project = $this->qcProject($designer);
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $project = $service->act($project->id, $qc, 0, 'qc_revision', ['targets' => ['sample-progress'], 'notes' => 'Correct sample'], $audit);
        $this->assertSame('sample-progress', $project->workflow->stage);
        $this->assertDatabaseHas('qc_revisions', ['project_id' => $project->id, 'target_stage' => 'sample-progress']);
        $project = $service->act($project->id, $designer, 1, 'complete_sample_progress', ['sample' => ['pic' => 'Designer',
            'sampleNumber' => 'SMP-REVISED', 'notes' => 'Corrected']], $audit);
        $this->assertSame('quality-control', $project->workflow->stage);
        $this->assertNull($project->workflow->qc_revision_target);
        $this->assertNull($project->workflow->qc_revision_targets);
        $this->expectException(\Symfony\Component\HttpKernel\Exception\HttpException::class);
        $service->act($project->id, $qc, 0, 'qc_advance', [], $audit);
    }
    public function test_fa_file_download_requires_project_link_and_read_permission(): void {
        $designer = $this->user('Designer'); $qc = $this->user('QC'); $project = $this->qcProject($designer);
        $file = $this->file($qc);
        $this->actingAs($qc, 'web');
        $this->get('/api/v1/projects/'.$project->id.'/fa-files/'.$file->id)->assertNotFound();
        $project = app(ProjectActionService::class)->act($project->id, $qc, 0, 'qc_advance', [], app(AuditWriter::class));
        app(ProjectActionService::class)->act($project->id, $qc, 1, 'fa_save', ['report' => $this->report(),
            'files' => [['id' => 'file-1', 'assetId' => $file->id]], '_newAssetIds' => [$file->id]], app(AuditWriter::class));
        $this->get('/api/v1/projects/'.$project->id.'/fa-files/'.$file->id)->assertOk();
    }
    public function test_revision_and_cancellation_preserve_history_and_enforce_permissions(): void {
        $designer = $this->user('Designer'); $qc = $this->user('QC'); $project = $this->qcProject($designer);
        $this->actingAs($designer, 'sanctum');
        $this->postJson('/api/v1/projects/'.$project->id.'/actions', ['action' => 'qc_advance', 'lockVersion' => 0, 'values' => []])->assertForbidden();
        $this->actingAs($qc, 'sanctum');
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class); $file = $this->file($qc);
        $project = $service->act($project->id, $qc, 0, 'qc_advance', [], $audit);
        $project = $service->act($project->id, $qc, 1, 'fa_save', ['report' => $this->report('Returned'),
            'files' => [['id' => 'one', 'assetId' => $file->id]], '_newAssetIds' => [$file->id]], $audit);
        $this->assertSame('fa-report', $project->workflow->stage);
        $project = $service->act($project->id, $qc, 2, 'sample_submit', ['submittedDate' => '2026-12-28'], $audit);
        $this->assertSame('sample-completed', $project->workflow->stage);
        $project = $service->act($project->id, $qc, 3, 'sample_revision', ['targets' => ['sample-progress'], 'notes' => 'Revise'], $audit);
        $this->assertSame('sample-progress', $project->workflow->stage);
        $this->assertDatabaseHas('qc_revisions', ['project_id' => $project->id, 'source' => 'sample-decision']);
        $this->assertSame(1, DB::table('fa_report_versions')->where('project_id', $project->id)->count());
        $this->assertSame(1, DB::table('sample_submissions')->where('project_id', $project->id)->count());
        $project->workflow->stage = 'sample-completed'; $project->workflow->save();
        $project = $service->act($project->id, $qc, 4, 'sample_decision', ['decision' => 'cancel', 'pic' => 'QC', 'notes' => 'Rejected'], $audit);
        $this->assertSame('cancelled', $project->workflow->current_status);
        $this->assertDatabaseHas('process_history', ['project_id' => $project->id, 'process' => 'sample_decision', 'status' => 'cancel']);
    }
    public function test_sample_submission_rejects_corrupted_fa_file(): void {
        $designer = $this->user('Designer'); $qc = $this->user('QC'); $project = $this->qcProject($designer);
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class); $file = $this->file($qc);
        $project = $service->act($project->id, $qc, 0, 'qc_advance', [], $audit);
        $project = $service->act($project->id, $qc, 1, 'fa_save', ['report' => $this->report('Returned'),
            'files' => [['id' => 'fa', 'assetId' => $file->id]], '_newAssetIds' => [$file->id]], $audit);
        Storage::disk('private')->put($file->storage_key, 'tampered');
        try {
            $service->act($project->id, $qc, 2, 'sample_submit', ['submittedDate' => '2026-12-28'], $audit);
            $this->fail('Corrupted FA file passed completion gate.');
        } catch (\Illuminate\Validation\ValidationException $error) {
            $this->assertArrayHasKey('files', $error->errors());
        }
        $this->assertDatabaseMissing('sample_submissions', ['project_id' => $project->id]);
    }
    public function test_offset_varnish_revision_captures_specification_and_reopens_only_its_branch(): void {
        $designer = $this->user('Designer'); $qc = $this->user('QC');
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'offset',
            'convertingRoute' => '', 'pic' => 'Designer', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
            'mainData' => ['custName' => 'Offset', 'component' => 'Box', 'boardQua' => 'Board', 'varnish' => 'Spot']], $designer);
        $project = $this->giveActiveDrawing($project);
        $service = app(ProjectActionService::class); $audit = app(AuditWriter::class);
        $project = $service->act($project->id, $designer, 0, 'offset_plan_submit', ['rows' => ['varnish'], 'remark' => 'Varnish'], $audit);
        $project = $service->act($project->id, $designer, 1, 'offset_prepress', ['saveAction' => 'continue', 'detail' => [
            'proofColor' => 'Ready', 'plot' => 'Ready', 'plate' => 'Ready', 'ink' => 'Ready', 'remark' => 'Ready']], $audit);
        $project = $service->act($project->id, $designer, 2, 'offset_material', ['saveAction' => 'continue', 'detail' => [
            'status' => 'released', 'requestDate' => '2026-12-28', 'quantity' => '1', 'unit' => 'sheet', 'remark' => 'Ready']], $audit);
        $project = $service->act($project->id, $designer, 3, 'offset_varnish', ['saveAction' => 'continue', 'detail' => [
            'status' => 'received', 'remark' => 'Received']], $audit);
        $project = $service->act($project->id, $designer, 4, 'offset_printing', ['complete' => true, 'notes' => 'Finished',
            'statuses' => ['printing' => 'Done', 'glue' => 'Done', 'finishing' => 'Done', 'diecut' => 'Done']], $audit);
        $this->assertSame('quality-control', $project->workflow->stage);
        $project = $service->act($project->id, $qc, 5, 'qc_revision', ['targets' => ['offset-varnish'], 'notes' => 'Repeat varnish'], $audit);
        $this->assertSame('offset-varnish', $project->workflow->stage);
        $snapshot = json_decode(DB::table('qc_revisions')->where('project_id', $project->id)->value('previous_data_json'), true);
        $this->assertSame('Spot', $snapshot['specification']['varnish']);
        $this->assertNull(DB::table('offset_varnish')->where('project_id', $project->id)->value('completed_at'));
        $this->assertDatabaseHas('offset_preparation_progress', ['project_id' => $project->id, 'step' => 'material']);
    }
}
