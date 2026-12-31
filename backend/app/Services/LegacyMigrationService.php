<?php
namespace App\Services;

use App\Models\Project;
use Illuminate\Support\Facades\DB;

final class LegacyMigrationService {
    private const STAGES = ['order','design-incoming','design-progress','review-approval','converting-design','converting-production',
        'tooling-progress','rubber-order-setting','material-request','sample-progress','offset-design','offset-prepress',
        'offset-material-request','offset-plate','offset-varnish','offset-press','quality-control','fa-report','submit-sample',
        'sample-completed','order-production','completed'];

    public function inspect(array $data, bool $includeIssues = false): array {
        $report = ['format' => 'cots-legacy-migration-report-v1', 'sourceSha256' => $data['sha256'],
            'origin' => $data['origin'], 'capturedAt' => $data['capturedAt'], 'inspectedAt' => now()->toIso8601String(),
            'summary' => ['orders' => count($data['orders']), 'manualTooling' => count($data['manualTooling']),
                'users' => count($data['users']), 'boardTypes' => count($data['boardTypes']),
                'faBatches' => count($data['faBatches']), 'sessionIssues' => count($data['sessionIssues'] ?? []),
                'readyProjects' => 0, 'alreadyImported' => 0, 'blockingErrors' => 0, 'missingDrawingBinary' => 0,
                'verifiedFaFiles' => 0, 'verifiedSampleFiles' => 0, 'unreferencedFaBatches' => 0],
            'preferencesNotImported' => $data['preferenceKeys'], 'sourcePresent' => $data['sourcePresent'],
            'masters' => ['users' => [], 'boardTypes' => [], 'manualTooling' => []],
            'projects' => [], 'errors' => [], 'warnings' => []];
        $this->inspectMasters($data, $report);
        foreach ($data['sourcePresent'] as $key => $present) if (! $present)
            $report['warnings'][] = "Browser localStorage key $key is absent; inspect this origin before cutover.";
        if ($includeIssues) $this->inspectIssues($data, $report);
        $ids = []; $codes = [];
        foreach ($data['orders'] as $index => $order) {
            $id = is_array($order) && is_string($order['id'] ?? null) ? $order['id'] : "row:$index";
            $code = is_array($order) && is_string($order['no'] ?? null) ? $order['no'] : '';
            $errors = []; $warnings = []; $fileCount = 0; $assets = [];
            if (! is_array($order)) {
                $report['projects'][] = ['index' => $index, 'id' => $id, 'code' => '', 'status' => 'blocked',
                    'fingerprint' => null, 'history' => 0, 'faFiles' => 0, 'assets' => [],
                    'errors' => ['Project row is not an object.'], 'warnings' => []];
                continue;
            }
            if (! $this->id($id) || ! $this->id($code)) $errors[] = 'Project ID and code must be nonempty strings no longer than 128.';
            if (isset($ids[$id])) $errors[] = "Duplicate project ID in backup: $id.";
            if ($code !== '' && isset($codes[$code])) $errors[] = "Duplicate project code in backup: $code.";
            $ids[$id] = true; if ($code !== '') $codes[$code] = true;
            if (! is_array($order['workflow'] ?? null) || ! is_array($order['mainData'] ?? null) ||
                ! is_array($order['lineage'] ?? null) || ! is_array($order['processHistory'] ?? null)) $errors[] = 'Missing workflow, mainData, lineage, or history.';
            if (! is_string($order['status'] ?? null) || ! is_string($order['process'] ?? null) ||
                ! is_numeric($order['progress'] ?? null) || ! is_string($order['stage'] ?? null))
                $errors[] = 'Missing project display status, process, progress, or stage.';
            if (is_array($order['lineage'] ?? null) && (! in_array($order['lineage']['entryType'] ?? null, ['new','version_up'], true) ||
                ! is_int($order['lineage']['versionNumber'] ?? null) || ($order['lineage']['versionNumber'] ?? -1) < 0))
                $errors[] = 'Invalid project lineage entry type or version.';
            if (($order['lineage']['entryType'] ?? null) === 'version_up' &&
                ! $this->id($order['lineage']['sourceProjectNo'] ?? null))
                $errors[] = 'Version-up project has no source project code.';
            if (isset($order['sourceProjectId']) && ! $this->id($order['sourceProjectId']))
                $errors[] = 'Invalid source project ID.';
            if (is_array($order['workflow'] ?? null)) {
                if (! in_array($order['stage'] ?? null, self::STAGES, true)) $errors[] = 'Unknown project stage.';
                if (! in_array($order['workflow']['preparationType'] ?? null, ['converting','offset'], true)) $errors[] = 'Unknown preparation type.';
                if (! in_array($order['workflow']['currentStatus'] ?? null, ['new','waiting','in_progress','completed','cancelled'], true)) $errors[] = 'Unknown workflow status.';
                if (! is_string($order['workflow']['currentStage'] ?? null) || ! is_string($order['workflow']['currentProcess'] ?? null)) $errors[] = 'Missing current workflow stage or process.';
            }
            foreach (['createdAt','updatedAt'] as $field) if (! $this->timestamp($order[$field] ?? null)) $errors[] = "Invalid $field timestamp.";
            foreach (['projectDate','deadline'] as $field) if (! $this->date($order[$field] ?? null, true)) $errors[] = "Invalid $field date.";
            if (is_array($order['processHistory'] ?? null)) foreach ($order['processHistory'] as $event) if (! is_array($event) || ! $this->timestamp($event['date'] ?? null)) { $errors[] = 'Invalid process history date.'; break; }
            $this->inspectStructure($order, $errors, $warnings);
            $fingerprint = hash('sha256', json_encode($order, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
            $existing = $this->id($id) ? Project::whereKey($id)->first() : null;
            if ($existing) {
                $anchor = DB::table('audit_events')->where('entity_type', 'project')->where('entity_id', $id)
                    ->where('action', 'legacy_imported')->where('request_fingerprint', $fingerprint)->exists();
                if (! $anchor) $errors[] = 'Project ID exists in backend with no matching import anchor.';
            }
            if ($this->id($code) && Project::where('project_no', $code)->where('id', '!=', $id)->exists()) $errors[] = 'Project code belongs to a different backend project.';
            $drawing = $order['workflow']['drawingLink'] ?? null;
            if (is_string($drawing) && str_starts_with($drawing, 'blob:')) {
                $warnings[] = 'Drawing blob URL has no recoverable binary; original file must be supplied separately.';
                $report['summary']['missingDrawingBinary']++;
            }
            $this->inspectFiles($order, $data['faBatches'], $errors, $warnings, $fileCount, $assets, $report);
            $actorNames = array_column(array_filter($data['users'], 'is_array'), 'name');
            foreach (is_array($order['processHistory'] ?? null) ? $order['processHistory'] : [] as $event) {
                if (! is_array($event)) continue;
                $name = $event['user'] ?? null;
                if (is_string($name) && $name !== '' && ! in_array($name, $actorNames, true) &&
                    ! DB::table('users')->where('name', $name)->exists()) $warnings[] = "Unmatched historical actor name: $name.";
            }
            $status = $errors ? 'blocked' : ($existing ? 'already_imported' : 'ready');
            $report['projects'][] = ['index' => $index, 'id' => $id, 'code' => $code, 'status' => $status,
                'fingerprint' => $fingerprint, 'history' => is_array($order['processHistory'] ?? null) ? count($order['processHistory']) : 0,
                'faFiles' => $fileCount, 'assets' => $assets,
                'errors' => array_values(array_unique($errors)), 'warnings' => array_values(array_unique($warnings))];
            if ($status === 'ready') $report['summary']['readyProjects']++;
            if ($status === 'already_imported') $report['summary']['alreadyImported']++;
        }
        $idCounts = []; $codeCounts = [];
        foreach ($report['projects'] as $project) {
            if ($this->id($project['id'])) $idCounts[$project['id']] = ($idCounts[$project['id']] ?? 0) + 1;
            if ($this->id($project['code'])) $codeCounts[$project['code']] = ($codeCounts[$project['code']] ?? 0) + 1;
        }
        foreach ($report['projects'] as &$project) {
            if (($idCounts[$project['id']] ?? 0) > 1) $project['errors'][] = 'Duplicate project ID in backup.';
            if (($codeCounts[$project['code']] ?? 0) > 1) $project['errors'][] = 'Duplicate project code in backup.';
        }
        unset($project);
        foreach ($data['orders'] as $index => $order) {
            if (! is_array($order)) continue;
            $source = $order['sourceProjectId'] ?? null;
            if ($source && ! isset($ids[$source]) && ! Project::whereKey($source)->exists())
                $report['projects'][$index]['errors'][] = "Missing source project ID: $source.";
            if ($source) {
                $sourceOrder = collect($data['orders'])->first(fn ($row) => is_array($row) && ($row['id'] ?? null) === $source);
                $sourceCode = $sourceOrder['no'] ?? Project::whereKey($source)->value('project_no');
                if ($sourceCode && ($order['lineage']['sourceProjectNo'] ?? null) !== $sourceCode)
                    $report['projects'][$index]['errors'][] = 'Source project ID and lineage source code disagree.';
            }
        }
        $referencedBatches = [];
        foreach ($data['orders'] as $order) if (is_array($order)) foreach (array_keys($this->faReferences($order)) as $batchId)
            $referencedBatches[$batchId] = true;
        foreach (array_keys($data['faBatches']) as $batchId) if (! isset($referencedBatches[$batchId])) {
            $report['summary']['unreferencedFaBatches']++;
            $report['warnings'][] = "Unreferenced FA batch $batchId remains only in raw backup; no project link can be inferred.";
        }
        foreach ($report['projects'] as &$project) if ($project['errors']) $project['status'] = 'blocked';
        unset($project);
        $report['summary']['readyProjects'] = count(array_filter($report['projects'], fn ($p) => $p['status'] === 'ready'));
        $report['summary']['alreadyImported'] = count(array_filter($report['projects'], fn ($p) => $p['status'] === 'already_imported'));
        $report['summary']['blockingErrors'] = count($report['errors']) + array_sum(array_map(fn ($p) => count($p['errors']), $report['projects']));
        if ($data['sessionIssues'] !== null) $report['warnings'][] = 'Session Issue Log was exported; it requires explicit --include-session-issues to import.';
        return $report;
    }

    private function id(mixed $value): bool { return is_string($value) && $value !== '' && strlen($value) <= 128; }
    private function timestamp(mixed $value): bool {
        if (! is_string($value) || ! preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/', $value)) return false;
        try { \Carbon\CarbonImmutable::parse($value); return true; } catch (\Throwable) { return false; }
    }
    private function date(mixed $value, bool $display = false): bool {
        if ($value === null || $value === '' || $value === '-') return true;
        if (! is_string($value)) return false;
        foreach ($display ? ['Y-m-d','d M Y'] : ['Y-m-d'] as $format) {
            $parsed = \DateTimeImmutable::createFromFormat('!'.$format, $value);
            if ($parsed && $parsed->format($format) === $value) return true;
        }
        return false;
    }
    private function inspectMasters(array $data, array &$report): void {
        foreach ([['users','users'], ['boardTypes','board_types'], ['manualTooling','offset_tooling_records']] as [$key,$table]) {
            $seen = [];
            foreach ($data[$key] as $index => $row) {
                $errors = []; $id = is_array($row) ? ($row['id'] ?? null) : null;
                if (! is_array($row)) { $report['errors'][] = 'Invalid master row.'; continue; }
                if (! $this->id($id)) $errors[] = 'Invalid identifier.';
                elseif (isset($seen[$id])) $errors[] = 'Duplicate identifier in backup.';
                $seen[$id ?? "row:$index"] = true;
                if ($key === 'users') {
                    if (! in_array($row['role'] ?? null, ['Superadmin','Designer','QC','Intern'], true) ||
                        ! in_array($row['status'] ?? null, ['Active','Inactive'], true) ||
                        ! filter_var($row['email'] ?? null, FILTER_VALIDATE_EMAIL)) $errors[] = 'Invalid user role, status, or email.';
                    if (array_key_exists('password', $row ?? []) || array_key_exists('passwordHash', $row ?? [])) $errors[] = 'Password data must not be imported.';
                    if (isset($row['lastActive']) && $row['lastActive'] !== 'Never' && ! $this->timestamp($row['lastActive']))
                        $report['warnings'][] = 'A browser user lastActive display label cannot be mapped to an exact timestamp; backup retains the label.';
                }
                if ($key === 'boardTypes' && (! is_string($row['name'] ?? null) ||
                    ! in_array($row['category'] ?? null, ['Single Wall','Double Wall','Duplex/Paperboard'], true))) $errors[] = 'Invalid board type.';
                $existing = $this->id($id) ? DB::table($table)->where('id', $id)->first() : null;
                if ($existing && $key === 'users' && ($existing->email !== ($row['email'] ?? null) || $existing->role !== ($row['role'] ?? null) ||
                    $existing->name !== ($row['name'] ?? null) || $existing->status !== ($row['status'] ?? null))) $errors[] = 'Backend user conflicts with browser user.';
                if ($existing && $key === 'boardTypes' && ($existing->name !== ($row['name'] ?? null) || $existing->category !== ($row['category'] ?? null) ||
                    $existing->status !== ($row['status'] ?? 'Active') || $existing->flute_type !== ($row['fluteType'] ?? ''))) $errors[] = 'Backend board type conflicts with browser board type.';
                if ($existing && $key === 'manualTooling') {
                    $anchor = DB::table('audit_events')->where('entity_type', 'offset_tooling')->where('entity_id', $id)
                        ->where('action', 'legacy_imported')->where('request_fingerprint', hash('sha256', json_encode($row)))->exists();
                    if ($existing->project_id !== null || ! $anchor) $errors[] = 'Manual tooling ID exists without matching import anchor.';
                }
                if ($key === 'users' && ! $existing && DB::table($table)->where('email', $row['email'] ?? '')->exists()) $errors[] = 'User email belongs to a different backend ID.';
                if ($key === 'boardTypes' && ! $existing && DB::table($table)->where('name', $row['name'] ?? '')->exists()) $errors[] = 'Board type name belongs to a different backend ID.';
                $report['masters'][$key][] = ['index' => $index, 'id' => $id, 'status' => $errors ? 'blocked' : ($existing ? 'existing' : 'ready'), 'errors' => $errors];
                array_push($report['errors'], ...$errors);
            }
        }
    }
    private function inspectFiles(array $order, array $batches, array &$errors, array &$warnings, int &$fileCount, array &$assets, array &$report): void {
        $refs = $this->faReferences($order);
        foreach ($refs as $batchId => $reference) {
            if (! isset($batches[$batchId])) { $errors[] = "Missing IndexedDB FA batch $batchId."; continue; }
            $names = []; $ids = [];
            foreach ($batches[$batchId] as $file) {
                $binary = $this->binary($file, 10485760);
                if ($binary === null) { $errors[] = "Invalid or missing FA binary in batch $batchId."; continue; }
                if (! $this->allowedFile($file, $binary)) $errors[] = "FA file type/content is invalid in batch $batchId.";
                if (! $this->id($file['id'] ?? null)) $errors[] = "Invalid FA file ID in batch $batchId.";
                if (isset($names[$file['name']]) || isset($ids[$file['id'] ?? ''])) $errors[] = "Duplicate FA file name or ID in batch $batchId.";
                $names[$file['name']] = true; $ids[$file['id'] ?? ''] = true;
                $assets[] = ['kind' => 'fa', 'batch' => $batchId, 'id' => $file['id'] ?? null,
                    'name' => $file['name'], 'size' => strlen($binary), 'sha256' => hash('sha256', $binary)];
                $fileCount++; $report['summary']['verifiedFaFiles']++;
            }
            if (count($batches[$batchId]) === 0) $errors[] = "Empty FA batch $batchId.";
            $metadata = $reference['attachments'] ?? [];
            if (is_array($metadata) && $metadata && count($metadata) !== count($batches[$batchId])) $errors[] = "FA metadata count differs from batch $batchId.";
            if (is_array($metadata) && $metadata) foreach ($metadata as $position => $item) {
                $binaryFile = $batches[$batchId][$position] ?? null;
                if (! is_array($item) || ! is_array($binaryFile) ||
                    ($item['id'] ?? null) !== ($binaryFile['id'] ?? null) ||
                    ($item['name'] ?? null) !== ($binaryFile['name'] ?? null) ||
                    ($item['size'] ?? null) !== ($binaryFile['size'] ?? null)) {
                    $errors[] = "FA metadata does not match binary batch $batchId."; break;
                }
            }
        }
        $sample = $order['sampleAttachment'] ?? null;
        if ($sample !== null) {
            $binary = $this->binary($sample, 1048576);
            if ($binary === null || ! $this->allowedFile($sample, $binary)) $errors[] = 'Sample attachment binary or type is invalid.';
            else { $report['summary']['verifiedSampleFiles']++; $assets[] = ['kind' => 'sample', 'name' => $sample['name'],
                'size' => strlen($binary), 'sha256' => hash('sha256', $binary)]; }
        }
        if (isset($order['faReport']['attachment']) && ! isset($order['faReport']['fileBatchId'])) {
            $binary = $this->binary($order['faReport']['attachment'], 10485760);
            if ($binary === null || ! $this->allowedFile($order['faReport']['attachment'], $binary)) $errors[] = 'Inline FA attachment binary or type is invalid.';
            else { $fileCount++; $report['summary']['verifiedFaFiles']++; $assets[] = ['kind' => 'fa', 'batch' => null,
                'name' => $order['faReport']['attachment']['name'], 'size' => strlen($binary), 'sha256' => hash('sha256', $binary)]; }
        }
        if (isset($order['faReport']) && ! $refs && ! isset($order['faReport']['attachment']))
            $errors[] = 'FA Report has no file batch or inline binary; report would be lost.';
    }
    public function faReferences(array $order): array {
        $refs = [];
        $walk = function ($value, int $depth) use (&$walk, &$refs): void {
            if ($depth > 40 || ! is_array($value)) return;
            if (is_string($value['fileBatchId'] ?? null)) $refs[$value['fileBatchId']] = $value;
            foreach ($value as $child) if (is_array($child)) $walk($child, $depth + 1);
        };
        $walk($order, 0);
        return $refs;
    }
    public function binary(mixed $file, int $max): ?string {
        if (! is_array($file) || ! is_string($file['name'] ?? null) || trim($file['name']) === '' ||
            ! is_int($file['size'] ?? null) || $file['size'] < 0 || $file['size'] > $max || ! is_string($file['base64'] ?? null)) return null;
        $binary = base64_decode($file['base64'], true);
        return $binary !== false && strlen($binary) === $file['size'] ? $binary : null;
    }
    private function allowedFile(array $file, string $binary): bool {
        $extension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
        if (! in_array($extension, ['pdf','png','jpg','jpeg','webp','gif','bmp','tif','tiff','txt','csv','doc','docx','xls','xlsx','ppt','pptx','zip','7z','rar','dwg','dxf','ai','psd','eps'], true)) return false;
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($binary) ?: 'application/octet-stream';
        if (in_array($mime, ['application/x-msdownload','application/x-dosexec','application/x-executable','application/x-elf','application/x-php','text/x-php'], true)) return false;
        $expected = match ($extension) { 'pdf' => ['application/pdf','application/octet-stream'], 'png' => ['image/png'],
            'jpg','jpeg' => ['image/jpeg'], 'webp' => ['image/webp'], 'gif' => ['image/gif'], default => null };
        return $expected === null || in_array($mime, $expected, true);
    }
    private function inspectStructure(array $order, array &$errors, array &$warnings): void {
        foreach (['faReport','offsetPrepress','offsetPreparationPlan','offsetVarnish','offsetPrinting'] as $key)
            if (isset($order[$key]) && ! is_array($order[$key])) $errors[] = "Invalid $key object.";
        foreach (['toolingOrders','rubberOrders','materialRequests','sampleProgress','offsetSpks','offsetToolingRecords',
            'offsetPreparationRecords','qcRevisions','sampleSubmissions'] as $key) if (isset($order[$key]) && (! is_array($order[$key]) || ! array_is_list($order[$key]))) $errors[] = "Invalid $key list.";
        foreach (['toolingOrders','rubberOrders','materialRequests','sampleProgress'] as $key) {
            $seen = [];
            foreach (is_array($order[$key] ?? null) ? $order[$key] : [] as $index => $record) {
                if (! is_array($record)) { $errors[] = "Invalid $key record."; continue; }
                $sequence = $record['sequence'] ?? ($index + 1);
                if (! is_int($sequence) || $sequence < 1 || isset($seen[$sequence])) $errors[] = "Invalid or duplicate $key sequence.";
                $seen[$sequence] = true;
            }
        }
        foreach (['offsetSpks','offsetToolingRecords','offsetPreparationRecords'] as $key) {
            $seen = [];
            foreach (is_array($order[$key] ?? null) ? $order[$key] : [] as $record) {
                if (! is_array($record)) { $errors[] = "Invalid $key record."; continue; }
                $id = $record['id'] ?? null;
                if (! $this->id($id) || isset($seen[$id])) $errors[] = "Invalid or duplicate $key identifier.";
                if ($id) $seen[$id] = true;
            }
        }
        if (isset($order['offsetToolingId']) && ! in_array($order['offsetToolingId'], array_column(array_filter(is_array($order['offsetToolingRecords'] ?? null) ? $order['offsetToolingRecords'] : [], 'is_array'), 'id'), true))
            $errors[] = 'Active Offset tooling ID has no project-owned record.';
        foreach (is_array($order['sampleSubmissions'] ?? null) ? $order['sampleSubmissions'] : [] as $row) if (! is_array($row) || ! is_string($row['submittedDate'] ?? null) || $row['submittedDate'] === '' || ! $this->date($row['submittedDate']) || ! $this->timestamp($row['recordedAt'] ?? null))
            $errors[] = 'Invalid sample submission date or timestamp.';
        foreach (is_array($order['qcRevisions'] ?? null) ? $order['qcRevisions'] : [] as $row) if (! is_array($row) || ! $this->timestamp($row['date'] ?? null) ||
            ! in_array($row['target'] ?? null, self::STAGES, true)) $errors[] = 'Invalid QC revision target or date.';
    }
    private function inspectIssues(array $data, array &$report): void {
        if ($data['sessionIssues'] === null) return;
        $seen = [];
        foreach ($data['sessionIssues'] as $row) {
            if (! is_array($row) || ! is_int($row['id'] ?? null) || $row['id'] <= 0 || isset($seen[$row['id']]) ||
                ! in_array($row['status'] ?? null, ['Open','Closed'], true) || ! $this->date($row['dateFound'] ?? null) ||
                ! is_array($row['history'] ?? null)) { $report['errors'][] = 'Invalid or duplicate session Issue Log record.'; continue; }
            $seen[$row['id']] = true;
            $existing = DB::table('issues')->where('id', $row['id'])->exists();
            if ($existing) {
                $anchor = DB::table('audit_events')->where('entity_type', 'issue')->where('entity_id', (string) $row['id'])
                    ->where('action', 'legacy_imported')->where('request_fingerprint', hash('sha256', json_encode($row)))->exists();
                if (! $anchor) $report['errors'][] = 'Session Issue Log ID conflicts with an existing backend issue.';
            }
            if (($row['incomingDesignId'] ?? null) && ! DB::table('projects')->where('id', $row['incomingDesignId'])->exists() &&
                ! in_array($row['incomingDesignId'], array_column(array_filter($data['orders'], 'is_array'), 'id'), true))
                $report['errors'][] = 'Session Issue Log references an absent project.';
            foreach ($row['history'] as $event) if (! is_array($event) || ! $this->timestamp($event['date'] ?? null))
                $report['errors'][] = 'Invalid session Issue Log history timestamp.';
        }
    }
}
