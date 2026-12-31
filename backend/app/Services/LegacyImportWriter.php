<?php
namespace App\Services;

use App\Models\FileAsset;
use App\Models\Project;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

final class LegacyImportWriter {
    private array $columns = [];
    private array $createdPaths = [];
    private array $userNames = [];

    public function apply(array $data, array $plan, bool $includeIssues = false): array {
        if ($plan['summary']['blockingErrors'] !== 0) throw new \RuntimeException('Dry run contains blocking errors; no import was started.');
        $result = ['users' => 0, 'boardTypes' => 0, 'manualTooling' => 0, 'projects' => 0,
            'alreadyImported' => 0, 'issues' => 0, 'faFiles' => 0, 'sampleFiles' => 0, 'reconciled' => [], 'errors' => []];
        foreach ($data['users'] as $row) {
            if (DB::table('users')->where('id', $row['id'])->exists()) continue;
            DB::transaction(function () use ($row) {
                DB::table('users')->insert(['id' => $row['id'], 'name' => $row['name'], 'email' => $row['email'],
                    'role' => $row['role'], 'status' => $row['status'], 'password_hash' => Hash::make('password123'),
                    'must_change_password' => true,
                    'last_active_at' => $this->lastActiveTime($row['lastActive'] ?? null), 'created_at' => now(), 'updated_at' => now()]);
                $this->auditMaster('user', $row);
            });
            $result['users']++;
        }
        foreach ($data['boardTypes'] as $row) {
            if (DB::table('board_types')->where('id', $row['id'])->exists()) continue;
            DB::transaction(function () use ($row) {
                DB::table('board_types')->insert(['id' => $row['id'], 'name' => $row['name'], 'category' => $row['category'],
                    'flute_type' => $row['fluteType'] ?? '', 'status' => $row['status'] ?? 'Active',
                    'created_at' => now(), 'updated_at' => now()]);
                $this->auditMaster('board_type', $row);
            });
            $result['boardTypes']++;
        }
        $this->userNames = DB::table('users')->get(['id','name'])->groupBy('name')->map(fn ($rows) => $rows->count() === 1 ? $rows[0]->id : null)->all();
        foreach ($data['manualTooling'] as $row) {
            if (DB::table('offset_tooling_records')->where('id', $row['id'])->exists()) continue;
            DB::transaction(function () use ($row) {
                $this->insert('offset_tooling_records', $row, ['id' => $row['id'], 'project_id' => null,
                    'status' => $row['status'] ?? '', 'recorded_at' => $this->time($row['recordedAt'] ?? null),
                    'updated_by_name' => $row['updatedBy'] ?? 'Legacy Browser'],
                    ['price_text' => 'price']);
                DB::table('audit_events')->insert(['entity_type' => 'offset_tooling', 'entity_id' => $row['id'],
                    'action' => 'legacy_imported', 'actor_name' => 'Migration CLI', 'occurred_at' => now(),
                    'idempotency_key' => 'legacy:tooling:'.hash('sha256', $row['id']),
                    'request_fingerprint' => hash('sha256', json_encode($row)),
                    'detail_json' => json_encode(['source' => 'legacy-browser'])]);
            });
            $result['manualTooling']++;
        }
        $pending = $data['orders'];
        while ($pending) {
            $progress = false;
            foreach ($pending as $index => $order) {
                $source = $order['sourceProjectId'] ?? null;
                if ($source && ! Project::whereKey($source)->exists()) continue;
                $fingerprint = $plan['projects'][$index]['fingerprint'];
                if (Project::whereKey($order['id'])->exists()) { $result['alreadyImported']++; unset($pending[$index]); $progress = true; continue; }
                $this->createdPaths = [];
                $projectResult = ['faFiles' => 0, 'sampleFiles' => 0];
                try {
                    DB::transaction(function () use ($order, $data, $fingerprint, &$projectResult) {
                        $this->project($order, $data, $fingerprint, $projectResult);
                    });
                    $result['projects']++;
                    $result['faFiles'] += $projectResult['faFiles'];
                    $result['sampleFiles'] += $projectResult['sampleFiles'];
                    $result['reconciled'][] = $projectResult['reconciled'];
                } catch (\Throwable $error) {
                    foreach ($this->createdPaths as $path) Storage::disk('private')->delete($path);
                    $result['errors'][] = ['projectId' => $order['id'], 'message' => $error->getMessage()];
                    return $result;
                }
                unset($pending[$index]); $progress = true;
            }
            if (! $progress) { $result['errors'][] = ['message' => 'Project lineage cycle or unresolved source project.']; break; }
        }
        if ($includeIssues && ! $result['errors']) $this->issues($data['sessionIssues'] ?? [], $data, $result);
        return $result;
    }
    private function actor(?string $name): ?string { return $name ? ($this->userNames[$name] ?? null) : null; }
    private function auditMaster(string $kind, array $row): void {
        DB::table('audit_events')->insert(['entity_type' => $kind, 'entity_id' => $row['id'],
            'action' => 'legacy_imported', 'actor_name' => 'Migration CLI', 'occurred_at' => now(),
            'idempotency_key' => 'legacy:'.$kind.':'.hash('sha256', $row['id']),
            'request_fingerprint' => hash('sha256', json_encode($row)),
            'detail_json' => json_encode(['source' => 'legacy-browser'])]);
    }
    private function lastActiveTime(mixed $value): ?string {
        if (! is_string($value) || ! preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/', $value)) return null;
        try { return $this->time($value); } catch (\Throwable) { return null; }
    }
    private function time(mixed $value, bool $optional = false): ?string {
        if (! is_string($value) || $value === '' || $value === '-' || $value === 'Never') {
            if ($optional) return null;
            throw new \RuntimeException('Required timestamp is missing.');
        }
        return \Carbon\CarbonImmutable::parse($value)->utc()->format('Y-m-d H:i:s.v');
    }
    private function date(mixed $value): ?string {
        if (! is_string($value) || $value === '' || $value === '-') return null;
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) return $value;
        return \Carbon\CarbonImmutable::createFromFormat('!d M Y', $value, 'Asia/Jakarta')->format('Y-m-d');
    }
    private function insert(string $table, array $source, array $overrides = [], array $aliases = []): void {
        $columns = $this->columns[$table] ??= Schema::getColumnListing($table);
        $values = [];
        foreach ($columns as $column) {
            if ($column === 'id' && ! array_key_exists('id', $overrides)) continue;
            $key = $aliases[$column] ?? ($column === 'set_value' ? 'set' : Str::camel($column));
            if (array_key_exists($key, $source) && ! is_array($source[$key])) $values[$column] = $source[$key];
        }
        foreach ($overrides as $column => $value) $values[$column] = $value;
        DB::table($table)->insert($values);
    }
    private function project(array $order, array $data, string $fingerprint, array &$result): void {
        $id = $order['id']; $workflow = $order['workflow']; $lineage = $order['lineage'];
        $created = $this->time($order['createdAt']); $updated = $this->time($order['updatedAt']);
        DB::table('projects')->insert([
            'id' => $id, 'project_no' => $order['no'], 'entry_type' => $lineage['entryType'] ?? 'new',
            'root_project_no' => $lineage['rootProjectNo'] ?? $order['no'], 'source_project_no' => $lineage['sourceProjectNo'] ?? null,
            'source_project_id' => $order['sourceProjectId'] ?? null, 'version_number' => $lineage['versionNumber'] ?? 0,
            'requirement_branch' => $order['requirementBranch'] ?? null, 'material_request_source' => $order['materialRequestSource'] ?? null,
            'customer' => $order['customer'] ?? '', 'product' => $order['product'] ?? '', 'description' => $order['description'] ?? '',
            'material' => $order['material'] ?? '', 'priority' => $order['priority'] ?? 'Medium', 'pic' => $order['pic'] ?? '',
            'project_date' => $this->date($order['projectDate'] ?? null), 'deadline' => $this->date($order['deadline'] ?? null),
            'lock_version' => 0, 'created_at' => $created, 'updated_at' => $updated,
        ]);
        $this->insert('project_main_data', $order['mainData'], ['project_id' => $id]);
        $forwarded = $workflow['materialForwarded'] ?? [];
        $finishing = $order['finishing'] ?? [];
        $this->insert('project_workflows', $workflow, [
            'project_id' => $id, 'preparation_type' => $workflow['preparationType'],
            'production_order' => is_array($workflow['productionOrder'] ?? null) ? null : ($workflow['productionOrder'] ?? null),
            'material_forwarded_tooling' => $forwarded['tooling'] ?? null, 'material_forwarded_rubber' => $forwarded['rubber'] ?? null,
            'stage' => $order['stage'], 'progress' => $workflow['progress'] ?? $order['progress'],
            'display_process' => $order['process'] ?? '', 'display_status' => $order['status'] ?? '',
            'display_tone' => $order['tone'] ?? 'neutral', 'display_progress' => $order['progress'] ?? 0,
            'drawing_link' => is_string($workflow['drawingLink'] ?? null) && str_starts_with($workflow['drawingLink'], 'blob:')
                ? null : ($workflow['drawingLink'] ?? null),
            'qc_revision_target' => $order['qcRevisionTarget'] ?? null,
            'qc_revision_targets' => isset($order['qcRevisionTargets']) ? json_encode($order['qcRevisionTargets']) : null,
            'fa_completed' => $finishing['faCompleted'] ?? false, 'sample_submitted' => $finishing['sampleSubmitted'] ?? false,
            'fa_update_only' => $finishing['faUpdateOnly'] ?? false, 'updated_at' => $updated,
        ]);
        foreach ($workflow['preparationOrders'] ?? [] as $kind) DB::table('project_preparation_selections')->insert(['project_id' => $id, 'kind' => $kind, 'selected_at' => $updated]);
        foreach ($order['processHistory'] as $event) $this->insert('process_history', $event, [
            'project_id' => $id, 'process' => $event['process'] ?? '', 'status' => $event['status'] ?? '',
            'occurred_at' => $this->time($event['date'] ?? null), 'actor_user_id' => $this->actor($event['user'] ?? null),
            'actor_name' => $event['user'] ?? 'Legacy Browser', 'change_summary' => $event['changeSummary'] ?? '',
            'deadline' => $this->date($event['deadline'] ?? null),
        ]);
        $this->converting($order, $created, $updated);
        $this->offset($order, $updated);
        $this->closing($order, $data['faBatches'], $result);
        DB::table('audit_events')->insert([
            'project_id' => $id, 'entity_type' => 'project', 'entity_id' => $id, 'action' => 'legacy_imported',
            'actor_name' => 'Migration CLI', 'occurred_at' => now(),
            'idempotency_key' => 'legacy:project:'.hash('sha256', $data['origin'].'|'.$id),
            'request_fingerprint' => $fingerprint,
            'detail_json' => json_encode(['origin' => $data['origin'], 'backupSha256' => $data['sha256'], 'sourceId' => $id]),
        ]);
        $project = Project::with(['workflow','mainData','history'])->findOrFail($id);
        $presented = app(ProjectPresenter::class)->order($project);
        if ($presented['stage'] !== $order['stage'] || $presented['workflow']['currentStatus'] !== $workflow['currentStatus'] ||
            count($presented['processHistory']) !== count($order['processHistory'])) throw new \RuntimeException('Post-import workflow/history parity failed.');
        foreach (['id' => 'id', 'no' => 'no', 'status' => 'status', 'process' => 'process'] as $source => $target)
            if (isset($order[$source]) && $presented[$target] !== $order[$source]) throw new \RuntimeException("Post-import $source parity failed.");
        foreach (['currentStage','currentProcess','preparationType'] as $field)
            if (isset($workflow[$field]) && $presented['workflow'][$field] !== $workflow[$field])
                throw new \RuntimeException("Post-import $field parity failed.");
        $counts = ['toolingOrders' => ['requirements', 'tooling'], 'rubberOrders' => ['requirements', 'rubber'],
            'materialRequests' => ['material_requests', null], 'sampleProgress' => ['sample_progress', null],
            'offsetSpks' => ['offset_spks', null], 'offsetPreparationRecords' => ['offset_branch_submissions', null],
            'qcRevisions' => ['qc_revisions', null], 'sampleSubmissions' => ['sample_submissions', null]];
        $reconciled = ['projectId' => $id, 'projectNo' => $order['no'], 'stage' => $order['stage'],
            'status' => $order['status'] ?? '', 'history' => count($order['processHistory']), 'records' => [],
            'faFiles' => $result['faFiles'], 'sampleFiles' => $result['sampleFiles'], 'attachmentChecksums' => []];
        foreach ($counts as $key => [$table, $kind]) {
            $query = DB::table($table)->where('project_id', $id);
            if ($kind) $query->where('kind', $kind);
            $actual = $query->count();
            $expected = count($order[$key] ?? []);
            if ($actual !== $expected) throw new \RuntimeException("Post-import $key count mismatch.");
            $reconciled['records'][$key] = $actual;
        }
        $assets = DB::table('file_assets as a')->leftJoin('fa_report_files as f', 'f.file_asset_id', '=', 'a.id')
            ->leftJoin('fa_report_versions as v', 'v.id', '=', 'f.fa_report_version_id')
            ->leftJoin('sample_files as s', 's.file_asset_id', '=', 'a.id')
            ->where(fn ($query) => $query->where('v.project_id', $id)->orWhere('s.project_id', $id))
            ->get(['a.storage_key','a.sha256','a.size_bytes']);
        foreach ($assets as $asset) {
            $bytes = Storage::disk('private')->get($asset->storage_key);
            if (strlen($bytes) !== (int) $asset->size_bytes || hash('sha256', $bytes) !== $asset->sha256)
                throw new \RuntimeException('Post-import attachment checksum mismatch.');
            $reconciled['attachmentChecksums'][] = $asset->sha256;
        }
        if ($assets->count() !== $result['faFiles'] + $result['sampleFiles'])
            throw new \RuntimeException('Post-import attachment count mismatch.');
        $result['reconciled'] = $reconciled;
    }
    private function converting(array $order, string $created, string $updated): void {
        $id = $order['id'];
        foreach (['toolingOrders' => 'tooling','rubberOrders' => 'rubber'] as $key => $kind) {
            foreach ($order[$key] ?? [] as $index => $record) $this->insert('requirements', $record, [
                'project_id' => $id, 'kind' => $kind, 'sequence' => $record['sequence'] ?? ($index + 1),
                'continued' => $record['continued'] ?? false, 'order_date' => $this->date($record['orderDate'] ?? null),
                'expected_date' => $this->date($record['expectedDate'] ?? null), 'arrival_date' => $this->date($record['arrivalDate'] ?? null),
                'created_at' => $created, 'updated_at' => $updated,
            ], ['price_text' => 'price']);
        }
        foreach ($order['materialRequests'] ?? [] as $index => $record) $this->insert('material_requests', $record, [
            'project_id' => $id, 'sequence' => $record['sequence'] ?? ($index + 1),
            'quantity_text' => $record['quantity'] ?? '', 'request_date' => $this->date($record['requestDate'] ?? null),
            'created_at' => $created, 'updated_at' => $updated,
        ]);
        foreach ($order['sampleProgress'] ?? [] as $index => $record) $this->insert('sample_progress', $record, [
            'project_id' => $id, 'sequence' => $record['sequence'] ?? ($index + 1),
            'deadline' => $this->date($record['deadline'] ?? null),
            'recorded_at' => $this->time($record['recordedAt'] ?? $updated),
        ]);
    }
    private function offset(array $order, string $updated): void {
        $id = $order['id'];
        foreach ($order['offsetSpks'] ?? [] as $record) $this->insert('offset_spks', $record, [
            'id' => $record['id'], 'project_id' => $id, 'status' => $record['status'] ?? 'draft',
            'deadline' => $this->date($record['deadline'] ?? null), 'created_at' => $this->time($record['createdAt'] ?? $updated),
        ], ['up_value' => 'up']);
        if (isset($order['offsetPrepress'])) $this->insert('offset_prepress', $order['offsetPrepress'], [
            'project_id' => $id, 'recorded_at' => $this->time($order['offsetPrepress']['recordedAt'] ?? $updated),
            'updated_by_user_id' => $this->actor($order['offsetPrepress']['updatedBy'] ?? null),
            'updated_by_name' => $order['offsetPrepress']['updatedBy'] ?? 'Legacy Browser',
        ]);
        $toolingRecords = $order['offsetToolingRecords'] ?? [];
        if (! $toolingRecords && isset($order['offsetTooling'])) $toolingRecords = [[...$order['offsetTooling'], 'id' => 'legacy-offset-tooling-'.$id]];
        $draft = $order['offsetPreparationPlan']['tooling']['draft'] ?? null;
        $draftId = is_array($draft) ? ($draft['id'] ?? 'legacy-offset-draft-'.hash('sha256', $id)) : null;
        foreach ($toolingRecords as $record) $this->tooling($record, $id, $updated);
        if ($draftId && ! collect($toolingRecords)->contains(fn ($row) => ($row['id'] ?? null) === $draftId))
            $this->tooling([...$draft, 'id' => $draftId], $id, $updated);
        if (isset($order['offsetPreparationPlan'])) {
            $plan = $order['offsetPreparationPlan'];
            $this->insert('offset_preparation_plans', $plan, ['project_id' => $id,
                'updated_at' => $this->time($plan['updatedAt'] ?? $updated),
                'updated_by_user_id' => $this->actor($plan['updatedBy'] ?? null),
                'updated_by_name' => $plan['updatedBy'] ?? 'Legacy Browser']);
            foreach (['material','tooling','varnish'] as $kind) if (isset($plan[$kind])) DB::table('offset_preparation_branches')->insert([
                'project_id' => $id, 'kind' => $kind, 'state' => $plan[$kind]['state'] ?? 'draft',
                'draft_tooling_id' => $kind === 'tooling' ? $draftId : null,
                'updated_at' => $this->time($plan['updatedAt'] ?? $updated),
            ]);
        }
        foreach ($order['offsetPreparationRecords'] ?? [] as $record) $this->insert('offset_branch_submissions', $record, [
            'id' => $record['id'], 'project_id' => $id, 'kind' => $record['kind'],
            'created_at' => $this->time($record['createdAt'] ?? $updated),
            'updated_at' => $this->time($record['updatedAt'] ?? $updated),
            'updated_by_user_id' => $this->actor($record['updatedBy'] ?? null),
            'updated_by_name' => $record['updatedBy'] ?? 'Legacy Browser',
        ]);
        foreach ($order['offsetPreparationProgress'] ?? [] as $step => $progress) {
            $completion = $progress['completion'] ?? null;
            DB::table('offset_preparation_progress')->insert(['project_id' => $id, 'step' => $step,
                'revision' => $progress['revision'] ?? 0,
                'completed_at' => $completion ? $this->time($completion['timestamp'] ?? null) : null,
                'completed_by_user_id' => $completion ? $this->actor($completion['actor'] ?? null) : null,
                'completed_by_name' => $completion['actor'] ?? null,
                'fingerprint' => isset($completion['fingerprint']) ? hash('sha256', $completion['fingerprint']) : null]);
        }
        if (isset($order['offsetVarnish'])) {
            $record = $order['offsetVarnish']; $completion = $record['completion'] ?? null;
            $this->insert('offset_varnish', $record, ['project_id' => $id, 'revision' => $record['revision'] ?? 0,
                'updated_at' => $this->time($record['updatedAt'] ?? $updated),
                'updated_by_user_id' => $this->actor($record['updatedBy'] ?? null), 'updated_by_name' => $record['updatedBy'] ?? 'Legacy Browser',
                'completed_at' => $completion ? $this->time($completion['timestamp'] ?? null) : null,
                'completed_by_user_id' => $completion ? $this->actor($completion['actor'] ?? null) : null,
                'completed_by_name' => $completion['actor'] ?? null,
                'fingerprint' => isset($completion['fingerprint']) ? hash('sha256', $completion['fingerprint']) : null,
            ]);
        }
        if (isset($order['offsetPrinting'])) {
            $record = $order['offsetPrinting']; $statuses = $record['statuses'] ?? [];
            $this->insert('offset_printing', $record, ['project_id' => $id,
                'printing_status' => $statuses['printing'] ?? 'Waiting', 'glue_status' => $statuses['glue'] ?? 'Waiting',
                'finishing_status' => $statuses['finishing'] ?? 'Waiting', 'diecut_status' => $statuses['diecut'] ?? 'Waiting',
                'recorded_at' => $this->time($record['recordedAt'] ?? $updated),
                'updated_by_user_id' => $this->actor($record['updatedBy'] ?? null), 'updated_by_name' => $record['updatedBy'] ?? 'Legacy Browser',
            ]);
        }
        if ($order['offsetToolingId'] ?? null) DB::table('projects')->where('id', $id)->update(['active_offset_tooling_id' => $order['offsetToolingId']]);
    }
    private function tooling(array $record, ?string $projectId, string $updated): void {
        $this->insert('offset_tooling_records', $record, [
            'id' => $record['id'], 'project_id' => $projectId, 'status' => $record['status'] ?? '',
            'order_date' => $this->date($record['orderDate'] ?? null), 'expected_date' => $this->date($record['expectedDate'] ?? null),
            'received_date' => $this->date($record['receivedDate'] ?? null),
            'recorded_at' => $this->time($record['recordedAt'] ?? $updated),
            'updated_by_user_id' => $this->actor($record['updatedBy'] ?? null), 'updated_by_name' => $record['updatedBy'] ?? 'Legacy Browser',
        ], ['price_text' => 'price']);
    }
    private function closing(array $order, array $batches, array &$result): void {
        $id = $order['id'];
        $groups = [];
        foreach ($order['qcRevisions'] ?? [] as $revision) {
            $groupKey = ($revision['date'] ?? '').'|'.($revision['source'] ?? 'qc').'|'.($revision['notes'] ?? '');
            $group = $groups[$groupKey] ??= 'legacy-'.hash('sha256', $id.'|'.$groupKey);
            DB::table('qc_revisions')->insert(['project_id' => $id, 'revision_group_id' => $group,
                'target_stage' => $revision['target'], 'label' => $revision['label'],
                'occurred_at' => $this->time($revision['date']), 'actor_user_id' => $this->actor($revision['user'] ?? null),
                'actor_name' => $revision['user'] ?? 'Legacy Browser', 'notes' => $revision['notes'] ?? '',
                'previous_data_json' => json_encode($revision['previousData'] ?? null), 'source' => $revision['source'] ?? 'qc']);
        }
        foreach ($order['sampleSubmissions'] ?? [] as $submission) DB::table('sample_submissions')->insert([
            'project_id' => $id, 'submitted_date' => $this->date($submission['submittedDate']),
            'recorded_at' => $this->time($submission['recordedAt']), 'actor_name' => 'Legacy Browser']);
        $references = app(LegacyMigrationService::class)->faReferences($order);
        $current = $order['faReport'] ?? null;
        if ($current && ! isset($current['fileBatchId']) && isset($current['attachment'])) {
            $references['inline:'.$id] = [...$current, 'attachments' => [[...$current['attachment'], 'id' => 'legacy-fa-file']]];
            $batches['inline:'.$id] = [[...$current['attachment'], 'id' => 'legacy-fa-file']];
        }
        if ($references) {
            $currentKey = $current['fileBatchId'] ?? ($current && isset($current['attachment']) ? 'inline:'.$id : array_key_last($references));
            $ordered = array_filter($references, fn ($key) => $key !== $currentKey, ARRAY_FILTER_USE_KEY);
            $ordered[$currentKey] = $references[$currentKey];
            $report = $current ?? $references[$currentKey];
            $this->insert('fa_reports', $report, ['project_id' => $id,
                'submission_date' => $this->date($report['submissionDate'] ?? null),
                'return_date' => $this->date($report['returnDate'] ?? null),
                'current_revision' => count($ordered), 'recorded_at' => $this->time($report['recordedAt'] ?? $order['updatedAt']),
                'updated_at' => $this->time($order['updatedAt']),
                'updated_by_user_id' => $this->actor($report['updatedBy'] ?? null),
                'updated_by_name' => $report['updatedBy'] ?? 'Legacy Browser',
            ]);
            $number = 0;
            foreach ($ordered as $batchKey => $reference) {
                $number++;
                $snapshot = ['schemaVersion' => 1];
                foreach (['iibPartCode','numberFa','submissionDate','submissionStatus','pic','returnStatus','returnDate','picCustomer','notes'] as $key)
                    $snapshot[$key] = $reference[$key] ?? null;
                $versionId = DB::table('fa_report_versions')->insertGetId([
                    'project_id' => $id, 'revision_no' => $number, 'snapshot_json' => json_encode($snapshot),
                    'legacy_file_batch_id' => str_starts_with($batchKey, 'inline:') ? null : $batchKey,
                    'saved_at' => $this->time($reference['recordedAt'] ?? $order['updatedAt']),
                    'saved_by_user_id' => $this->actor($reference['updatedBy'] ?? null),
                    'saved_by_name' => $reference['updatedBy'] ?? 'Legacy Browser',
                ]);
                foreach ($batches[$batchKey] as $position => $file) {
                    $binary = app(LegacyMigrationService::class)->binary($file, 10485760);
                    if ($binary === null) throw new \RuntimeException('FA binary changed after preflight.');
                    $asset = $this->asset($binary, $file, 'legacy-fa', $reference['recordedAt'] ?? $order['updatedAt'], $reference['updatedBy'] ?? 'Legacy Browser');
                    DB::table('fa_report_files')->insert(['fa_report_version_id' => $versionId, 'file_asset_id' => $asset->id,
                        'legacy_attachment_id' => $file['id'] ?? null, 'position' => $position]);
                    $result['faFiles']++;
                }
            }
        }
        if (isset($order['sampleAttachment'])) {
            $file = $order['sampleAttachment'];
            $binary = app(LegacyMigrationService::class)->binary($file, 1048576);
            if ($binary === null) throw new \RuntimeException('Sample binary changed after preflight.');
            $asset = $this->asset($binary, $file, 'sample', $file['uploadedAt'] ?? $order['updatedAt'], $file['uploadedBy'] ?? 'Legacy Browser');
            $eventId = DB::table('process_history')->where('project_id', $id)->where('process', 'sample_attachment_uploaded')->orderByDesc('id')->value('id');
            $sampleId = DB::table('sample_files')->insertGetId(['project_id' => $id, 'file_asset_id' => $asset->id,
                'uploaded_at' => $this->time($file['uploadedAt'] ?? $order['updatedAt']),
                'uploaded_by_user_id' => $this->actor($file['uploadedBy'] ?? null),
                'uploaded_by_name' => $file['uploadedBy'] ?? 'Legacy Browser', 'process_history_id' => $eventId]);
            DB::table('projects')->where('id', $id)->update(['active_sample_file_id' => $sampleId]);
            $result['sampleFiles']++;
        }
    }
    private function asset(string $binary, array $metadata, string $kind, string $at, string $actor): FileAsset {
        $name = trim(str_replace(['\\','/'], '', $metadata['name']));
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($binary) ?: 'application/octet-stream';
        $id = (string) Str::uuid(); $folder = $kind === 'legacy-fa' ? 'fa' : 'sample';
        $staging = '.staging/'.$id; $final = $folder.'/'.$id; $disk = Storage::disk('private');
        if (! $disk->put($staging, $binary)) throw new \RuntimeException('Could not stage legacy binary.');
        try {
            if ($disk->size($staging) !== strlen($binary) || hash('sha256', $disk->get($staging)) !== hash('sha256', $binary))
                throw new \RuntimeException('Legacy staging checksum mismatch.');
            if (! $disk->move($staging, $final) || $disk->size($final) !== strlen($binary) ||
                hash('sha256', $disk->get($final)) !== hash('sha256', $binary)) throw new \RuntimeException('Legacy final checksum mismatch.');
            $this->createdPaths[] = $final;
            return FileAsset::create(['id' => $id, 'storage_disk' => 'private', 'storage_key' => $final,
                'original_name' => $name, 'size_bytes' => strlen($binary), 'mime_type' => $mime, 'sha256' => hash('sha256', $binary),
                'uploaded_at' => $this->time($at), 'uploaded_by_user_id' => $this->actor($actor), 'uploaded_by_name' => $actor,
                'source_kind' => $kind]);
        } catch (\Throwable $error) { if ($disk->exists($final)) $disk->delete($final); throw $error; }
        finally { if ($disk->exists($staging)) $disk->delete($staging); }
    }
    private function issues(array $issues, array $data, array &$result): void {
        foreach ($issues as $issue) {
            if (DB::table('issues')->where('id', $issue['id'])->exists()) continue;
            DB::transaction(function () use ($issue, $data) {
                $id = $issue['id'];
                $this->insert('issues', $issue, ['id' => $id, 'project_id' => $issue['incomingDesignId'] ?: null,
                    'project_code' => $issue['projectCode'] ?? '', 'date_found' => $this->date($issue['dateFound']),
                    'action_text' => $issue['action'], 'target_date' => $this->date($issue['targetDate'] ?? null),
                    'date_closed' => $this->date($issue['dateClosed'] ?? null),
                    'created_at' => now(), 'updated_at' => now()]);
                foreach ($issue['history'] ?? [] as $event) DB::table('issue_history')->insert([
                    'issue_id' => $id, 'occurred_at' => $this->time($event['date']),
                    'actor_user_id' => $this->actor($event['user'] ?? null), 'actor_name' => $event['user'] ?? 'Legacy Browser',
                    'summary' => $event['summary'] ?? 'Legacy issue event']);
                DB::table('audit_events')->insert(['entity_type' => 'issue', 'entity_id' => (string) $id, 'action' => 'legacy_imported',
                    'actor_name' => 'Migration CLI', 'occurred_at' => now(), 'idempotency_key' => 'legacy:issue:'.hash('sha256', $data['origin'].'|'.$id),
                    'request_fingerprint' => hash('sha256', json_encode($issue)), 'detail_json' => json_encode(['origin' => $data['origin']])]);
            });
            $result['issues']++;
        }
    }
}
