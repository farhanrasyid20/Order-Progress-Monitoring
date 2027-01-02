<?php

namespace App\Services;

use App\Models\Project;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use ZipArchive;

class XlsxProjectImportService {
    public const MAX_ROWS = 200;
    public const MAX_BYTES = 2097152;

    public function fields(): array {
        $fixed = [
            'mcNo' => 'MC No', 'custName' => 'Customer Name', 'partNo' => 'PartNo', 'component' => 'Component',
            'entryType' => 'Project Type', 'previousProjectCode' => 'Previous Sample Number',
            'preparationType' => 'Preparation Type', 'convertingRoute' => 'Converting Method',
            'pic' => 'Designer', 'projectDate' => 'Project Date', 'deadline' => 'Deadline',
        ];
        foreach (ProjectService::importMainFields() as $key) if (! isset($fixed[$key]))
            $fixed[$key] = preg_replace('/(?<!^)[A-Z]/', ' $0', ucfirst($key));
        return $fixed;
    }

    public function schema(): array {
        $choices = [
            'entryType' => ['new','version_up'], 'preparationType' => ['converting','offset'],
            'convertingRoute' => ['by_design','by_production'], 'printing' => ['Yes','No'],
            'assembly' => ['Yes','No'], 'unit' => ['PCS','SET'],
            'boardQua' => ['Woodfree','Art Paper','Art Cartoon','Ivory','Duplex','Aceboard','Kraft','Tesliner'],
            'printingSide' => ['1 side','2 side'], 'printingMachine' => ['CD102','SM102','Sumitomo','GTO54','SC900','SG1115'],
            'manfJoin1' => ['Glue','Hot Melt','Stitching Single','Stitching Double'],
            'grammage' => array_map(fn ($value) => $value.' gsm', [60,70,80,100,120,150,175,210,230,260,300,310,400]),
            'varnish' => ['WB Block Varnish','WB Spot Varnish','OPV Block Varnish','OPV Spot Varnish'],
            'lamination' => ['Glossy','Matte'], 'coatingSide' => ['1 side','2 side'],
            'emboss' => ['Yes','No'], 'deboss' => ['Yes','No'], 'hotprint' => ['Yes','No'], 'spotUv' => ['Yes','No'],
        ];
        $choices['singDoub'] = DB::table('board_types')->where('status', 'Active')->orderBy('name')->pluck('name')->all();
        return ['fields' => $this->fields(), 'required' => ['mcNo','custName','partNo','component'],
            'choices' => $choices, 'maxRows' => self::MAX_ROWS, 'maxBytes' => self::MAX_BYTES];
    }

    private function invalid(string $message): never { throw ValidationException::withMessages(['file' => [$message]]); }

    protected function zipAvailable(): bool { return class_exists(ZipArchive::class); }

    private function readSheet(UploadedFile $file): array {
        if (strtolower($file->getClientOriginalExtension()) !== 'xlsx' || $file->getSize() > self::MAX_BYTES) $this->invalid('Select an .xlsx file of at most 2 MB.');
        if (! $this->zipAvailable()) abort(503, 'Excel import is unavailable on this server.');
        $zip = new ZipArchive();
        if ($zip->open($file->getRealPath()) !== true) $this->invalid('Invalid XLSX file.');
        try {
            if ($zip->numFiles > 300) $this->invalid('XLSX contains too many parts.');
            $uncompressed = 0;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $stat = $zip->statIndex($i);
                $name = $stat['name'];
                $uncompressed += $stat['size'];
                if ($uncompressed > 12000000 || str_contains($name, '..') || str_contains($name, '\\') || str_starts_with($name, '/') ||
                    str_contains(strtolower($name), 'externallinks') || str_contains(strtolower($name), 'embeddings/') ||
                    str_ends_with(strtolower($name), 'vbaproject.bin'))
                    $this->invalid('XLSX contains unsafe or oversized content.');
            }
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $name = $zip->getNameIndex($i);
                if (! str_starts_with($name, 'xl/worksheets/') && ! str_ends_with($name, '.rels')) continue;
                $part = $zip->getFromIndex($i);
                if ($part === false || str_contains($part, '<!DOCTYPE') || preg_match('/<(?:\w+:)?f(?:\s|>)/i', $part) ||
                    preg_match('/<(?:\w+:)?hyperlink(?:\s|>)/i', $part) || stripos($part, 'TargetMode="External"') !== false)
                    $this->invalid('XLSX contains formulas or external links.');
            }
            if ($zip->getFromName('[Content_Types].xml') === false || $zip->getFromName('xl/workbook.xml') === false) $this->invalid('Invalid XLSX structure.');
            $xml = $zip->getFromName('xl/worksheets/sheet1.xml');
            if ($xml === false || str_contains($xml, '<!DOCTYPE') || preg_match('/<(?:\w+:)?f(?:\s|>)/i', $xml) || preg_match('/<(?:\w+:)?hyperlink(?:\s|>)/i', $xml))
                $this->invalid('The Projects sheet is missing or contains formulas or links.');
            $shared = [];
            $strings = $zip->getFromName('xl/sharedStrings.xml');
            if ($strings !== false) {
                if (str_contains($strings, '<!DOCTYPE')) $this->invalid('Unsafe XLSX XML.');
                $doc = simplexml_load_string($strings, 'SimpleXMLElement', LIBXML_NONET);
                if ($doc === false) $this->invalid('Invalid XLSX shared strings.');
                foreach ($doc->si as $item) {
                    $text = (string) $item->t;
                    foreach ($item->r as $run) $text .= (string) $run->t;
                    $shared[] = $text;
                }
            }
            $sheet = simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NONET);
            if ($sheet === false) $this->invalid('Invalid Projects worksheet.');
            $codeColumns = [];
            foreach (array_keys($this->fields()) as $index => $key) if (in_array($key, ['mcNo','previousProjectCode','partNo','partNo2'], true)) $codeColumns[] = $index;
            $rows = [];
            foreach ($sheet->sheetData->row as $row) {
                $number = (int) $row['r'];
                if ($number < 1 || $number > self::MAX_ROWS + 1) $this->invalid('Worksheet exceeds the 200-row limit.');
                $cells = [];
                foreach ($row->c as $cell) {
                    $reference = (string) $cell['r'];
                    if (! preg_match('/^([A-Z]+)\d+$/', $reference, $match)) $this->invalid('Invalid cell address.');
                    $column = 0;
                    foreach (str_split($match[1]) as $letter) $column = $column * 26 + ord($letter) - 64;
                    $kind = (string) $cell['t'];
                    if (isset($cell->f) || isset($cell->hyperlink) || $kind === 'e') $this->invalid('Formulas, links, and error cells are not allowed.');
                    $value = $kind === 's' ? ($shared[(int) $cell->v] ?? null) : ($kind === 'inlineStr' ? (string) $cell->is->t : (string) $cell->v);
                    if ($value === null || mb_strlen($value) > 10000) $this->invalid('Invalid cell value.');
                    if ($value !== '' && in_array($column - 1, $codeColumns, true) && ! in_array($kind, ['s','inlineStr','str'], true))
                        $this->invalid('MC No and other project codes must be stored as Excel text to preserve leading zeros.');
                    $cells[$column - 1] = $value;
                }
                $rows[$number] = $cells;
            }
            return $rows;
        } finally { $zip->close(); }
    }

    public function inspect(UploadedFile $file, User $actor): array {
        $rows = $this->readSheet($file);
        $fields = $this->fields();
        $headers = array_values($fields);
        $actual = $rows[1] ?? [];
        if (count($actual) !== count($headers) || collect($headers)->contains(fn ($header, $index) => ($actual[$index] ?? null) !== $header))
            $this->invalid('Template headers do not match the current Import Projects template.');
        $sheetHash = hash_file('sha256', $file->getRealPath());
        $schema = $this->schema();
        $seen = []; $seenBusiness = []; $result = [];
        $identity = app(NewProjectIdentity::class);
        $existingBusiness = $identity->existingKeys();
        foreach ($rows as $number => $cells) {
            if ($number === 1 || ! count(array_filter($cells, fn ($value) => trim($value) !== ''))) continue;
            $values = [];
            foreach (array_keys($fields) as $index => $key)
                $values[$key] = in_array($key, ['custName','partNo'], true) ? ($cells[$index] ?? '') : trim($cells[$index] ?? '');
            $errors = [];
            $maxLength = ['previousProjectCode' => 128, 'pic' => 160, 'remark' => 10000];
            foreach ($values as $key => $value) {
                if (mb_strlen($value) > ($maxLength[$key] ?? 255)) $errors[] = "$fields[$key] exceeds its length limit.";
                if ($value !== '' && preg_match('/^[=+@-]/', ltrim($value))) $errors[] = "$fields[$key] contains unsafe spreadsheet content.";
            }
            foreach ($schema['required'] as $key) if (trim($values[$key]) === '') $errors[] = "$fields[$key] is required.";
            foreach (['projectDate','deadline'] as $key) if ($values[$key] !== '') {
                $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $values[$key]);
                if (! $date || $date->format('Y-m-d') !== $values[$key]) $errors[] = "$fields[$key] must use YYYY-MM-DD.";
            }
            foreach ($schema['choices'] as $key => $choices) if ($values[$key] !== '' && ! in_array($values[$key], $choices, true)) {
                if ($key !== 'manfJoin1' && ($key !== 'boardQua' || $values['preparationType'] === 'offset'))
                    $errors[] = "$fields[$key] has an invalid choice.";
            }
            if ($values['entryType'] === 'version_up' && $values['previousProjectCode'] === '') $errors[] = 'Previous Sample Number is required for Version Up.';
            if ($values['preparationType'] !== 'converting' && $values['convertingRoute'] !== '') $errors[] = 'Converting Method requires Converting.';
            $signature = hash('sha256', json_encode($values, JSON_UNESCAPED_UNICODE));
            if (isset($seen[$signature])) $errors[] = 'Duplicate of Excel row '.$seen[$signature].'.';
            else $seen[$signature] = $number;
            $linkedVersion = false;
            if ($values['entryType'] === 'version_up' && $values['previousProjectCode'] !== '') {
                try {
                    $source = app(VersionUpReference::class)->resolve($values['previousProjectCode']);
                    app(VersionUpReference::class)->validateInput($source, [
                        'mainData' => $values, 'preparationType' => $values['preparationType'], 'convertingRoute' => $values['convertingRoute'],
                    ]);
                    $linkedVersion = true;
                } catch (ValidationException $error) { $errors[] = 'Version Up reference or route is invalid.'; }
            }
            $businessKey = ! $linkedVersion
                ? $identity->key($values['custName'], $values['partNo']) : null;
            $businessDuplicate = false;
            if ($businessKey !== null) {
                if (isset($seenBusiness[$businessKey])) {
                    $errors[] = 'Customer Name and PartNo duplicate Excel row '.$seenBusiness[$businessKey].'.';
                    $businessDuplicate = true;
                } elseif (isset($existingBusiness[$businessKey])) {
                    $errors[] = 'Customer Name and PartNo already exist in the database.';
                    $businessDuplicate = true;
                }
                $seenBusiness[$businessKey] ??= $number;
            }
            $key = $this->rowKey($actor, $sheetHash, $number);
            $prior = DB::table('audit_events')->where('idempotency_key', $key)->first();
            $status = trim($values['partNo']) === '' ? 'invalid' :
                ($prior || $businessDuplicate || isset($seen[$signature]) && $seen[$signature] !== $number ? 'duplicate' : ($errors ? 'invalid' : 'valid'));
            if ($prior) $errors[] = 'This Excel row was already imported.';
            $priorResult = $prior ? json_decode($prior->idempotency_result_json ?? 'null', true) : null;
            $result[] = ['row' => $number, 'mcNo' => $values['mcNo'], 'customer' => $values['custName'], 'partNo' => $values['partNo'],
                'component' => $values['component'], 'preparationType' => $values['preparationType'], 'convertingRoute' => $values['convertingRoute'],
                'status' => $status, 'errors' => $errors, 'values' => $values,
                'existingProjectId' => $priorResult['projectId'] ?? null];
        }
        return ['hash' => $sheetHash, 'rows' => $result, 'summary' => [
            'total' => count($result), 'valid' => count(array_filter($result, fn ($row) => $row['status'] === 'valid')),
            'invalid' => count(array_filter($result, fn ($row) => $row['status'] === 'invalid')),
            'duplicate' => count(array_filter($result, fn ($row) => $row['status'] === 'duplicate')),
        ]];
    }

    private function rowKey(User $actor, string $sheetHash, int $number): string {
        return 'bulk:'.hash('sha256', $actor->id.':'.$sheetHash.':'.$number);
    }

    public function import(UploadedFile $file, User $actor, array $selected, AuditWriter $audit, bool $retried = false): array {
        $preview = $this->inspect($file, $actor);
        $byNumber = collect($preview['rows'])->keyBy('row');
        if (! $selected || count($selected) > self::MAX_ROWS || count($selected) !== count(array_unique($selected)))
            throw ValidationException::withMessages(['rows' => ['Select at least one distinct valid Excel row.']]);
        foreach ($selected as $number) if (! is_int($number) || ! in_array($byNumber[$number]['status'] ?? null, ['valid','duplicate'], true) ||
            ($byNumber[$number]['status'] ?? null) === 'duplicate' && ! ($byNumber[$number]['existingProjectId'] ?? null))
            throw ValidationException::withMessages(['rows' => ['An invalid or duplicate Excel row was selected. Refresh preview.']]);
        sort($selected, SORT_NUMERIC);
        try { return app(NewProjectIdentity::class)->runLocked(fn () => DB::transaction(function () use ($preview, $byNumber, $selected, $actor, $audit) {
            $created = [];
            foreach ($selected as $number) {
                $row = $byNumber[$number];
                $values = $row['values'];
                $idempotencyKey = $this->rowKey($actor, $preview['hash'], $number);
                $prior = DB::table('audit_events')->where('idempotency_key', $idempotencyKey)->first();
                if ($prior) {
                    $priorResult = json_decode($prior->idempotency_result_json ?? 'null', true);
                    $old = Project::find($priorResult['projectId'] ?? '');
                    if (! $old) throw ValidationException::withMessages(['rows' => ['Previous import requires review.']]);
                    $created[] = ['row' => $number, 'projectId' => $old->id, 'sampleNumber' => $old->project_no, 'alreadyImported' => true];
                    continue;
                }
                $main = array_intersect_key($values, array_fill_keys(ProjectService::importMainFields(), true));
                $input = ['entryType' => $values['entryType'] ?: 'new', 'previousProjectCode' => $values['previousProjectCode'],
                    'preparationType' => $values['preparationType'], 'convertingRoute' => $values['convertingRoute'],
                    'pic' => $values['pic'] ?: $actor->name, 'projectDate' => $values['projectDate'],
                    'deadline' => $values['deadline'], 'drawingLink' => '', 'mainData' => $main];
                if ($input['entryType'] === 'new') app(NewProjectIdentity::class)->assertAvailable($main);
                $project = app(ProjectService::class)->createImportedDraft($input, $actor);
                $audit->write($actor, 'project', $project->id, 'bulk_import_created', ['excel_row' => $number], $project->id);
                DB::table('audit_events')->insert(['entity_type' => 'bulk_import_row', 'entity_id' => $project->id,
                    'project_id' => $project->id, 'action' => 'imported', 'actor_user_id' => $actor->id,
                    'actor_name' => $actor->name, 'occurred_at' => now(), 'idempotency_key' => $idempotencyKey,
                    'request_fingerprint' => $preview['hash'], 'idempotency_result_json' => json_encode(['projectId' => $project->id]),
                    'detail_json' => json_encode(['row' => $number])]);
                $created[] = ['row' => $number, 'projectId' => $project->id, 'sampleNumber' => $project->project_no];
            }
            return ['created' => $created, 'count' => count(array_filter($created, fn ($item) => ! ($item['alreadyImported'] ?? false)))];
        })); }
        catch (\Illuminate\Database\UniqueConstraintViolationException $error) {
            if ($retried) throw $error;
            return $this->import($file, $actor, $selected, $audit, true);
        }
    }
}
