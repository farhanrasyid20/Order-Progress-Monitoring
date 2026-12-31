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

class FaAttachmentActivityTest extends TestCase {
    use RefreshDatabase;

    private function report(string $notes = ''): array {
        return ['iibPartCode' => '', 'numberFa' => 'FA-ACT', 'submissionDate' => '2026-12-30',
            'submissionStatus' => 'Submitted', 'pic' => 'QC', 'returnStatus' => 'Pending',
            'returnDate' => null, 'picCustomer' => '', 'notes' => $notes];
    }
    private function save(string $id, int $version, array $files, array $uploads = [], ?string $operation = null, string $notes = ''): array {
        return $this->post('/api/v1/projects/'.$id.'/actions', [
            'action' => 'fa_save', 'lockVersion' => $version,
            'values' => json_encode(['report' => $this->report($notes), 'files' => $files, 'attachmentOperation' => $operation]),
            'faFiles' => $uploads,
        ])->assertOk()->json('data.project');
    }
    public function test_active_files_and_all_attachment_actions_have_distinct_history_without_copying_old_files(): void {
        Storage::fake('private');
        $qc = User::create(['id' => 'fa-activity-qc', 'name' => 'QC', 'email' => 'fa-activity@example.test', 'role' => 'QC', 'status' => 'Active']);
        $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '',
            'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'pic' => 'QC',
            'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
            'mainData' => ['custName' => 'Customer', 'component' => 'Box', 'boardQua' => 'Board']], $qc);
        $project->workflow->stage = 'quality-control'; $project->workflow->save();
        $project = app(ProjectActionService::class)->act($project->id, $qc, 0, 'qc_advance', [], app(AuditWriter::class));
        $this->actingAs($qc, 'sanctum');
        $id = $project->id;

        $first = $this->save($id, 1, [['id' => 'a', 'uploadIndex' => 0], ['id' => 'b', 'uploadIndex' => 1]], [
            UploadedFile::fake()->createWithContent('same.pdf', '%PDF-1.7 original'),
            UploadedFile::fake()->createWithContent('note.txt', 'First note'),
        ]);
        $this->assertCount(2, $first['faReport']['attachments']);
        $oldAsset = $first['faReport']['attachments'][0]['assetId'];
        $noteAsset = $first['faReport']['attachments'][1]['assetId'];
        $this->assertDatabaseHas('process_history', ['project_id' => $id, 'process' => 'fa_files_uploaded', 'actor_user_id' => $qc->id]);

        $second = $this->save($id, 2, [['id' => 'a', 'assetId' => $oldAsset], ['id' => 'b', 'assetId' => $noteAsset], ['id' => 'c', 'uploadIndex' => 0]], [
            UploadedFile::fake()->createWithContent('extra.txt', 'Extra note'),
        ]);
        $this->assertCount(3, $second['faReport']['attachments']);
        $extraAsset = $second['faReport']['attachments'][2]['assetId'];
        $this->assertDatabaseHas('process_history', ['project_id' => $id, 'process' => 'fa_file_added', 'actor_user_id' => $qc->id]);

        $third = $this->save($id, 3, [['id' => 'a', 'uploadIndex' => 0], ['id' => 'b', 'assetId' => $noteAsset], ['id' => 'c', 'assetId' => $extraAsset]], [
            UploadedFile::fake()->createWithContent('same.pdf', '%PDF-1.7 replacement'),
        ]);
        $newAsset = $third['faReport']['attachments'][0]['assetId'];
        $this->assertNotSame($oldAsset, $newAsset);
        $replace = DB::table('process_history')->where('project_id', $id)->where('process', 'fa_file_replaced')->first();
        $this->assertNotNull($replace);
        $this->assertStringContainsString($oldAsset, $replace->remark);
        $this->assertStringContainsString($newAsset, $replace->remark);
        $this->assertStringContainsString(hash('sha256', '%PDF-1.7 original'), $replace->remark);
        $this->assertStringContainsString(hash('sha256', '%PDF-1.7 replacement'), $replace->remark);
        $this->assertNotNull($replace->occurred_at);
        $this->assertSame('QC', $replace->actor_name);

        $sameContent = $this->save($id, 4, [['id' => 'a', 'uploadIndex' => 0], ['id' => 'b', 'assetId' => $noteAsset], ['id' => 'c', 'assetId' => $extraAsset]], [
            UploadedFile::fake()->createWithContent('same.pdf', '%PDF-1.7 replacement'),
        ]);
        $this->assertSame(4, $sameContent['lockVersion']);
        $this->assertSame(3, DB::table('fa_report_versions')->where('project_id', $id)->count());
        $this->assertSame(4, DB::table('file_assets')->where('source_kind', 'fa')->count());

        $refs = [['id' => 'a', 'assetId' => $newAsset], ['id' => 'b', 'assetId' => $noteAsset], ['id' => 'c', 'assetId' => $extraAsset]];
        $this->save($id, 4, $refs, [], null, 'Metadata only');
        $this->assertSame(1, DB::table('process_history')->where('project_id', $id)->where('process', 'fa_file_replaced')->count());
        $this->assertSame(0, DB::table('process_history')->where('project_id', $id)->where('process', 'fa_files_replaced')->count());

        $fifth = $this->save($id, 5, [['id' => 'a', 'assetId' => $newAsset], ['id' => 'c', 'assetId' => $extraAsset]], [], null, 'Metadata only');
        $this->assertCount(2, $fifth['faReport']['attachments']);
        $this->assertDatabaseHas('process_history', ['project_id' => $id, 'process' => 'fa_file_removed', 'actor_user_id' => $qc->id]);

        $last = $this->save($id, 6, [['id' => 'new', 'uploadIndex' => 0]], [
            UploadedFile::fake()->createWithContent('final.pdf', '%PDF-1.7 final'),
        ], 'replace_all');
        $this->assertCount(1, $last['faReport']['attachments']);
        $this->assertSame('final.pdf', $last['faReport']['attachments'][0]['name']);
        $this->assertDatabaseHas('process_history', ['project_id' => $id, 'process' => 'fa_files_replaced', 'actor_user_id' => $qc->id]);
        $this->assertSame(6, DB::table('fa_report_versions')->where('project_id', $id)->count());
        $this->assertSame(5, DB::table('file_assets')->where('source_kind', 'fa')->count());
        $this->get('/api/v1/projects/'.$id.'/fa-files/'.$oldAsset)->assertOk();
        $this->get('/api/v1/projects/'.$id.'/fa-files/'.$noteAsset)->assertOk();
        $this->assertSame('final.pdf', $this->getJson('/api/v1/projects/'.$id)->assertOk()->json('data.project.faReport.attachments.0.name'));
    }
}
