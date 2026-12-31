<?php
namespace Tests\Integration;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use App\Services\LegacyBackupReader;
use App\Services\LegacyMigrationService;
use App\Services\LegacyImportWriter;
use Tests\TestCase;

class MySqlPhase10MigrationTest extends TestCase {
    private function backup(array $overrides = []): array {
        $fa = ['id' => 'legacy-fa-1', 'name' => 'fa.pdf', 'size' => 13, 'mimeType' => 'application/pdf', 'base64' => base64_encode('%PDF-1.7 test')];
        $sample = ['name' => 'sample.pdf', 'size' => 15, 'mimeType' => 'application/pdf', 'base64' => base64_encode('%PDF-1.7 sample'),
            'uploadedAt' => '2026-12-28T10:00:00.000Z', 'uploadedBy' => 'Legacy QC'];
        $order = [
            'id' => 'legacy-project-phase10', 'no' => '2612991',
            'lineage' => ['entryType' => 'new', 'rootProjectNo' => '2612991', 'sourceProjectNo' => null, 'versionNumber' => 0],
            'mainData' => ['custName' => 'Legacy Customer', 'component' => 'Legacy Box', 'boardQua' => 'Board'],
            'workflow' => ['preparationType' => 'converting', 'convertingRoute' => 'by_design', 'currentStage' => 'closing',
                'currentProcess' => 'Sample Decision', 'currentStatus' => 'waiting', 'progress' => 99,
                'drawingLink' => 'blob:http://localhost:3000/lost-drawing'],
            'toolingOrders' => [], 'rubberOrders' => [], 'materialRequests' => [], 'sampleProgress' => [
                ['sequence' => 1, 'pic' => 'Legacy QC', 'deadline' => '-', 'sampleNumber' => 'SMP-LEGACY',
                    'notes' => 'Saved', 'recordedAt' => '2026-12-28T09:00:00.000Z']],
            'processHistory' => [
                ['process' => 'new_project', 'status' => 'new', 'date' => '2026-12-28T08:00:00.000Z',
                    'user' => 'Legacy QC', 'changeSummary' => 'Created', 'remark' => ''],
                ['process' => 'sample_attachment_uploaded', 'status' => 'uploaded', 'date' => '2026-12-28T10:00:00.000Z',
                    'user' => 'Legacy QC', 'changeSummary' => 'Sample file uploaded.', 'remark' => 'sample.pdf'],
            ],
            'faReport' => ['iibPartCode' => 'IIB', 'numberFa' => 'FA-LEGACY', 'submissionDate' => '2026-12-28',
                'submissionStatus' => 'Submitted', 'pic' => 'Legacy QC', 'returnStatus' => 'Returned', 'returnDate' => '2026-12-28',
                'picCustomer' => '', 'notes' => 'Saved', 'attachments' => [[ 'id' => $fa['id'], 'name' => $fa['name'],
                    'size' => $fa['size'], 'mimeType' => $fa['mimeType']]], 'fileBatchId' => 'legacy-batch-1',
                'recordedAt' => '2026-12-28T09:30:00.000Z', 'updatedBy' => 'Legacy QC'],
            'finishing' => ['faCompleted' => true, 'sampleSubmitted' => true],
            'sampleSubmissions' => [['submittedDate' => '2026-12-28', 'recordedAt' => '2026-12-28T09:45:00.000Z']],
            'sampleAttachment' => $sample,
            'createdAt' => '2026-12-28T08:00:00.000Z', 'updatedAt' => '2026-12-28T10:00:00.000Z',
            'customer' => 'Legacy Customer', 'product' => 'Legacy Box', 'description' => 'Saved', 'material' => 'Board',
            'priority' => 'Medium', 'process' => 'Sample Decision', 'pic' => 'Legacy QC', 'projectDate' => '28 Dec 2026',
            'deadline' => '-', 'status' => 'Waiting for Sample Decision', 'tone' => 'warning', 'stage' => 'sample-completed', 'progress' => 99,
        ];
        $orders = [$order];
        if (isset($overrides['order'])) $orders = [[...$order, ...$overrides['order']]];
        if (isset($overrides['orders'])) $orders = $overrides['orders'];
        return [
            'format' => 'cots-legacy-backup-v1', 'origin' => 'http://localhost:3000', 'capturedAt' => '2026-12-28T11:00:00.000Z',
            'localStorage' => [
                'cots-workflow-orders-v1' => json_encode($orders),
                'cots-offset-manual-tooling-v1' => '[]',
                'cots-users-v1' => json_encode([['id' => 'legacy-qc-phase10', 'name' => 'Legacy QC',
                    'email' => 'legacy-qc-phase10@example.test', 'role' => 'QC', 'status' => 'Active', 'lastActive' => 'Just now']]),
                'cots-board-types-v1' => json_encode([['id' => 'legacy-board-phase10', 'name' => 'Legacy Board',
                    'category' => 'Single Wall', 'fluteType' => 'B', 'status' => 'Active']]),
            ],
            'indexedDb' => ['database' => 'cots-fa-report-files', 'store' => 'reports',
                'batches' => $overrides['batches'] ?? [['key' => 'legacy-batch-1', 'value' => [$fa]]]],
            'sessionIssues' => null,
        ];
    }
    public function test_dry_run_import_idempotency_attachments_and_conflicts_on_testing_only(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        DB::beginTransaction();
        $path = storage_path('framework/testing/legacy-phase10-fixture.json');
        $report = storage_path('framework/testing/legacy-phase10-report.json');
        try {
            Storage::fake('private');
            File::ensureDirectoryExists(dirname($path));
            File::put($path, json_encode($this->backup()));
            $sha = hash_file('sha256', $path);
            $this->artisan('legacy:reconcile', ['path' => $path, '--report' => $report])->assertExitCode(0);
            $dry = json_decode(File::get($report), true);
            $this->assertSame(1, $dry['summary']['readyProjects']);
            $this->assertSame(1, $dry['summary']['missingDrawingBinary']);
            $this->assertDatabaseMissing('projects', ['id' => 'legacy-project-phase10']);
            $this->artisan('legacy:reconcile', ['path' => $path, '--apply' => true, '--sha256' => str_repeat('0', 64), '--report' => $report])->assertExitCode(2);
            $this->assertDatabaseMissing('projects', ['id' => 'legacy-project-phase10']);
            $this->artisan('legacy:reconcile', ['path' => $path, '--apply' => true, '--sha256' => $sha, '--report' => $report])->assertExitCode(0);
            $imported = json_decode(File::get($report), true);
            $this->assertSame(1, $imported['importResult']['projects']);
            $this->assertSame(1, $imported['importResult']['faFiles']);
            $this->assertSame(1, $imported['importResult']['sampleFiles']);
            $this->assertDatabaseHas('projects', ['id' => 'legacy-project-phase10', 'project_no' => '2612991']);
            $this->assertNull(DB::table('project_workflows')->where('project_id', 'legacy-project-phase10')->value('drawing_link'));
            $this->assertTrue(\Illuminate\Support\Facades\Hash::check('password123', \App\Models\User::findOrFail('legacy-qc-phase10')->password_hash));
            $this->assertDatabaseHas('users', ['id' => 'legacy-qc-phase10', 'must_change_password' => true]);
            $this->assertDatabaseHas('audit_events', ['entity_type' => 'user', 'entity_id' => 'legacy-qc-phase10', 'action' => 'legacy_imported']);
            $this->assertDatabaseHas('audit_events', ['entity_type' => 'board_type', 'entity_id' => 'legacy-board-phase10', 'action' => 'legacy_imported']);
            $this->assertNull(DB::table('users')->where('id', 'legacy-qc-phase10')->value('last_active_at'));
            $this->assertDatabaseHas('fa_reports', ['project_id' => 'legacy-project-phase10', 'number_fa' => 'FA-LEGACY']);
            $this->assertDatabaseHas('sample_progress', ['project_id' => 'legacy-project-phase10', 'sample_number' => 'SMP-LEGACY']);
            $this->assertSame(2, DB::table('process_history')->where('project_id', 'legacy-project-phase10')->count());
            $this->assertCount(2, $imported['importResult']['reconciled'][0]['attachmentChecksums']);
            $this->artisan('legacy:reconcile', ['path' => $path, '--apply' => true, '--sha256' => $sha, '--report' => $report])->assertExitCode(0);
            $this->assertSame(1, DB::table('projects')->where('id', 'legacy-project-phase10')->count());
            File::put($path, json_encode($this->backup(['order' => ['no' => '2612999']])));
            $this->artisan('legacy:reconcile', ['path' => $path, '--report' => $report])->assertExitCode(2);
            $this->assertGreaterThan(0, json_decode(File::get($report), true)['summary']['blockingErrors']);
        } finally { DB::rollBack(); File::delete([$path, $report]); }
    }
    public function test_preflight_rejects_duplicate_invalid_missing_binary_and_backend_collision(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        $path = storage_path('framework/testing/legacy-phase10-invalid.json');
        try {
            $base = $this->backup();
            $orders = json_decode($base['localStorage']['cots-workflow-orders-v1'], true);
            $base['localStorage']['cots-workflow-orders-v1'] = json_encode([$orders[0], $orders[0]]);
            File::put($path, json_encode($base));
            $plan = app(LegacyMigrationService::class)->inspect(app(LegacyBackupReader::class)->read($path));
            $this->assertGreaterThan(0, $plan['summary']['blockingErrors']);
            $this->assertSame(0, $plan['summary']['readyProjects']);
            $base = $this->backup(['batches' => []]);
            File::put($path, json_encode($base));
            $plan = app(LegacyMigrationService::class)->inspect(app(LegacyBackupReader::class)->read($path));
            $this->assertStringContainsString('Missing IndexedDB FA batch', implode(' ', $plan['projects'][0]['errors']));
            $base = $this->backup(['order' => ['sampleAttachment' => ['name' => 'sample.pdf', 'size' => 3, 'base64' => '@@@']]]);
            File::put($path, json_encode($base));
            $plan = app(LegacyMigrationService::class)->inspect(app(LegacyBackupReader::class)->read($path));
            $this->assertStringContainsString('Sample attachment binary', implode(' ', $plan['projects'][0]['errors']));
            $base = $this->backup(['order' => ['createdAt' => 'not-a-date']]);
            File::put($path, json_encode($base));
            $plan = app(LegacyMigrationService::class)->inspect(app(LegacyBackupReader::class)->read($path));
            $this->assertStringContainsString('Invalid createdAt', implode(' ', $plan['projects'][0]['errors']));
            File::put($path, json_encode($this->backup(['order' => ['faReport' => 'corrupt']])));
            $plan = app(LegacyMigrationService::class)->inspect(app(LegacyBackupReader::class)->read($path));
            $this->assertStringContainsString('Invalid faReport', implode(' ', $plan['projects'][0]['errors']));
            $metadataMismatch = $this->backup();
            $metadataMismatch['indexedDb']['batches'][0]['value'][0]['name'] = 'different.pdf';
            File::put($path, json_encode($metadataMismatch));
            $plan = app(LegacyMigrationService::class)->inspect(app(LegacyBackupReader::class)->read($path));
            $this->assertStringContainsString('FA metadata does not match', implode(' ', $plan['projects'][0]['errors']));
            DB::table('projects')->insert(['id' => 'legacy-project-phase10', 'project_no' => 'EXISTING-PHASE10',
                'entry_type' => 'new', 'root_project_no' => 'EXISTING-PHASE10', 'version_number' => 0,
                'customer' => 'Backend existing', 'product' => 'Box', 'description' => '', 'material' => '',
                'priority' => 'Medium', 'pic' => '', 'lock_version' => 0, 'created_at' => now(), 'updated_at' => now()]);
            File::put($path, json_encode($this->backup()));
            $plan = app(LegacyMigrationService::class)->inspect(app(LegacyBackupReader::class)->read($path));
            $this->assertStringContainsString('Project ID exists', implode(' ', $plan['projects'][0]['errors']));
            $this->assertSame('EXISTING-PHASE10', DB::table('projects')->where('id', 'legacy-project-phase10')->value('project_no'));
        } finally { DB::rollBack(); File::delete($path); }
    }
    public function test_failed_project_rolls_back_database_and_private_files_then_retries(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        $path = storage_path('framework/testing/legacy-phase10-recovery.json');
        try {
            Storage::fake('private');
            File::put($path, json_encode($this->backup()));
            $data = app(LegacyBackupReader::class)->read($path);
            $plan = app(LegacyMigrationService::class)->inspect($data);
            $this->assertSame(0, $plan['summary']['blockingErrors']);
            $existingFaFiles = Storage::disk('private')->allFiles('fa');
            $broken = $data;
            $broken['orders'][0]['sampleAttachment']['base64'] = '@@@';
            $result = app(LegacyImportWriter::class)->apply($broken, $plan);
            $this->assertCount(1, $result['errors']);
            $this->assertSame(0, $result['faFiles']);
            $this->assertDatabaseMissing('projects', ['id' => 'legacy-project-phase10']);
            $this->assertSame($existingFaFiles, Storage::disk('private')->allFiles('fa'));
            $retry = app(LegacyImportWriter::class)->apply($data, app(LegacyMigrationService::class)->inspect($data));
            $this->assertSame(1, $retry['projects']);
            $this->assertSame(1, $retry['faFiles']);
            $this->assertSame(1, $retry['sampleFiles']);
        } finally { DB::rollBack(); File::delete($path); }
    }
    public function test_offset_revisions_lineage_and_manual_tooling_survive_retry(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        $path = storage_path('framework/testing/legacy-phase10-offset.json');
        try {
            Storage::fake('private');
            $backup = $this->backup();
            $order = json_decode($backup['localStorage']['cots-workflow-orders-v1'], true)[0];
            $order['id'] = 'legacy-offset-phase10'; $order['no'] = '2612992';
            $order['lineage'] = ['entryType' => 'version_up', 'rootProjectNo' => '2612991',
                'sourceProjectNo' => '2612991', 'versionNumber' => 1];
            $order['sourceProjectId'] = 'legacy-project-phase10';
            $order['workflow']['preparationType'] = 'offset';
            $order['workflow']['convertingRoute'] = null;
            $order['offsetSpks'] = [['id' => 'legacy-spk-phase10', 'status' => 'submitted',
                'createdAt' => '2026-12-28T09:00:00.000Z']];
            $order['offsetPrepress'] = ['recordedAt' => '2026-12-28T09:01:00.000Z', 'updatedBy' => 'Legacy QC'];
            $order['offsetToolingRecords'] = [['id' => 'legacy-tooling-phase10', 'status' => 'ordered',
                'recordedAt' => '2026-12-28T09:02:00.000Z', 'updatedBy' => 'Legacy QC']];
            $order['offsetToolingId'] = 'legacy-tooling-phase10';
            $order['offsetPreparationPlan'] = ['remark' => 'Parallel preparation', 'updatedAt' => '2026-12-28T09:03:00.000Z',
                'updatedBy' => 'Legacy QC', 'material' => ['state' => 'submitted'],
                'tooling' => ['state' => 'submitted'], 'varnish' => ['state' => 'submitted']];
            $order['offsetPreparationRecords'] = [['id' => 'legacy-offset-submission-phase10', 'kind' => 'material',
                'state' => 'submitted', 'createdAt' => '2026-12-28T09:04:00.000Z',
                'updatedAt' => '2026-12-28T09:04:00.000Z', 'updatedBy' => 'Legacy QC']];
            $order['offsetPreparationProgress'] = ['material' => ['revision' => 2, 'completion' => [
                'timestamp' => '2026-12-28T09:05:00.000Z', 'actor' => 'Legacy QC', 'fingerprint' => 'source-fingerprint']]];
            $order['offsetVarnish'] = ['status' => 'Completed', 'revision' => 1,
                'updatedAt' => '2026-12-28T09:06:00.000Z', 'updatedBy' => 'Legacy QC'];
            $order['offsetPrinting'] = ['statuses' => ['printing' => 'Done', 'glue' => 'Done', 'finishing' => 'Done', 'diecut' => 'Done'],
                'recordedAt' => '2026-12-28T09:07:00.000Z', 'updatedBy' => 'Legacy QC'];
            $order['qcRevisions'] = [['target' => 'offset-press', 'label' => 'Press',
                'date' => '2026-12-28T09:08:00.000Z', 'user' => 'Legacy QC', 'notes' => 'Revise press',
                'previousData' => ['status' => 'Pending'], 'source' => 'qc']];
            $parent = json_decode($backup['localStorage']['cots-workflow-orders-v1'], true)[0];
            $backup['localStorage']['cots-workflow-orders-v1'] = json_encode([$order, $parent]);
            $backup['localStorage']['cots-offset-manual-tooling-v1'] = json_encode([['id' => 'manual-tooling-phase10',
                'status' => 'ordered', 'recordedAt' => '2026-12-28T08:00:00.000Z', 'updatedBy' => 'Legacy QC']]);
            File::put($path, json_encode($backup));
            $data = app(LegacyBackupReader::class)->read($path);
            $plan = app(LegacyMigrationService::class)->inspect($data);
            $this->assertSame(0, $plan['summary']['blockingErrors']);
            $first = app(LegacyImportWriter::class)->apply($data, $plan);
            $this->assertSame([], $first['errors']);
            $this->assertSame(2, $first['projects']);
            $this->assertDatabaseHas('projects', ['id' => 'legacy-offset-phase10', 'source_project_id' => 'legacy-project-phase10', 'version_number' => 1]);
            $this->assertSame(3, DB::table('offset_preparation_branches')->where('project_id', 'legacy-offset-phase10')->count());
            $this->assertSame(hash('sha256', 'source-fingerprint'), DB::table('offset_preparation_progress')->where('project_id', 'legacy-offset-phase10')->where('step', 'material')->value('fingerprint'));
            $this->assertSame(1, DB::table('qc_revisions')->where('project_id', 'legacy-offset-phase10')->count());
            $this->assertSame(1, DB::table('offset_tooling_records')->whereNull('project_id')->where('id', 'manual-tooling-phase10')->count());
            $secondPlan = app(LegacyMigrationService::class)->inspect($data);
            $this->assertSame(0, $secondPlan['summary']['blockingErrors']);
            $second = app(LegacyImportWriter::class)->apply($data, $secondPlan);
            $this->assertSame(2, $second['alreadyImported']);
            $this->assertSame(0, $second['manualTooling']);
        } finally { DB::rollBack(); File::delete($path); }
    }
    public function test_session_issue_requires_explicit_choice_and_preserves_history(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        $path = storage_path('framework/testing/legacy-phase10-issues.json');
        try {
            Storage::fake('private');
            $backup = $this->backup();
            $backup['sessionIssues'] = [[
                'id' => 912345, 'incomingDesignId' => 'legacy-project-phase10', 'projectCode' => '2612991',
                'source' => 'Legacy Customer', 'partCode' => 'PART', 'productDescription' => 'Box',
                'dateFound' => '2026-12-28', 'errorDescription' => 'Check', 'category' => 'Size / Dimension',
                'preparedBy' => 'Legacy QC', 'foundBy' => 'Customer', 'action' => 'Corrected',
                'targetDate' => '2026-12-28', 'status' => 'Closed', 'dateClosed' => '2026-12-28',
                'remark' => '', 'history' => [['date' => '2026-12-28T10:00:00.000Z', 'user' => 'Legacy QC', 'summary' => 'Issue created.']],
            ]];
            File::put($path, json_encode($backup));
            $data = app(LegacyBackupReader::class)->read($path);
            $plan = app(LegacyMigrationService::class)->inspect($data);
            $this->assertSame(0, $plan['summary']['blockingErrors']);
            $result = app(LegacyImportWriter::class)->apply($data, $plan);
            $this->assertSame(0, $result['issues']);
            $this->assertDatabaseMissing('issues', ['id' => 912345]);
            $plan = app(LegacyMigrationService::class)->inspect($data, true);
            $result = app(LegacyImportWriter::class)->apply($data, $plan, true);
            $this->assertSame(1, $result['issues']);
            $this->assertDatabaseHas('issues', ['id' => 912345, 'project_id' => 'legacy-project-phase10', 'status' => 'Closed']);
            $this->assertSame(1, DB::table('issue_history')->where('issue_id', 912345)->count());
            $retry = app(LegacyImportWriter::class)->apply($data, app(LegacyMigrationService::class)->inspect($data, true), true);
            $this->assertSame(0, $retry['issues']);
        } finally { DB::rollBack(); File::delete($path); }
    }
}
