<?php
namespace App\Services;

use App\Models\Project;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ProjectService {
    private const COMMON = ['mcNo','component','custName','partNo','partNo2','set','sub','singDoub','width','length','dieCutSht','boardQua','corFlut','creaseL','creaseW','slotting','iSizeL','iSizeW','iSizeH','printing','colours','dispFlag','unit','manfJoin1','manfJoin2','weight','assembly','colour2','colour3','colour4','colour5','finishing','fgWeight'];
    private const OPTIONAL = ['liner1','fluting1','liner2','middleLiner','fluting2','liner3','paperboardType','paperboardGsm','fgQuantity','imposition','grammage','printingSide','printingMachine','varnish','lamination','coatingSide','specialEffect','pantoneCount','specialColourCount','emboss','deboss','hotprint','spotUv'];

    public static function importMainFields(): array { return array_values(array_unique([...self::COMMON, ...self::OPTIONAL, 'remark'])); }

    public function validateFormMainData(array $mainData, string $preparationType): void {
        if (! is_string($mainData['custName'] ?? null) || trim($mainData['custName']) === '') throw ValidationException::withMessages(['mainData.custName' => ['Customer Name is required.']]);
        if ($preparationType === 'converting' && (! is_string($mainData['component'] ?? null) || trim($mainData['component']) === '')) throw ValidationException::withMessages(['mainData.component' => ['Component is required.']]);
    }

    public function create(array $input, User $actor): Project {
        for ($attempt = 0; $attempt < 3; $attempt++) {
            try { return DB::transaction(fn () => $this->createOnce($input, $actor)); }
            catch (\Illuminate\Database\UniqueConstraintViolationException $e) { if ($attempt === 2) throw $e; }
        }
        throw new \RuntimeException('Project number allocation failed');
    }

    public function createImportedDraft(array $input, User $actor): Project {
        for ($attempt = 0; $attempt < 3; $attempt++) {
            try { return DB::transaction(fn () => $this->createOnce($input, $actor, true)); }
            catch (\Illuminate\Database\UniqueConstraintViolationException $e) { if ($attempt === 2) throw $e; }
        }
        throw new \RuntimeException('Project number allocation failed');
    }

    public function createStandalone(string $kind, array $values, bool $continue, User $actor): Project {
        if (! in_array($kind, ['tooling','rubber'], true)) throw ValidationException::withMessages(['kind' => ['Invalid requirement kind.']]);
        $detail = app(ConvertingRequirementRules::class)->validate($values['requirement'] ?? [], $continue, $kind);
        if (! trim($values['customer'] ?? '') || ! trim($values['product'] ?? '')) throw ValidationException::withMessages(['customer' => ['Customer and Product / Component are required.']]);
        for ($attempt = 0; $attempt < 3; $attempt++) {
            try { return DB::transaction(function () use ($kind, $values, $continue, $detail, $actor) {
                $code = $this->nextCode();
                $id = 'standalone-'.$kind.'-'.Str::uuid();
                $ready = $continue && in_array($detail['status'], ['received','ready'], true);
                $stage = $ready ? 'material-request' : ($kind === 'tooling' ? 'tooling-progress' : 'rubber-order-setting');
                $display = match ($stage) {
                    'tooling-progress' => ['Order Tooling','Waiting for Tooling','info',56],
                    'rubber-order-setting' => ['Order Rubber','Waiting for Rubber','warning',70],
                    default => ['Request Material / Create MI','Waiting for Material Request','warning',74],
                };
                $project = Project::create([
                    'id' => $id, 'project_no' => $code, 'entry_type' => 'new', 'root_project_no' => $code, 'lock_version' => 0,
                    'requirement_branch' => $kind, 'customer' => trim($values['customer']), 'product' => trim($values['product']),
                    'description' => $values['description'] ?? '', 'material' => $values['material'] ?? '',
                    'priority' => $values['priority'] ?? 'Medium', 'pic' => trim($values['pic'] ?? '') ?: trim($detail['requestedBy']) ?: '-',
                    'project_date' => ($values['projectDate'] ?? '') ?: null, 'deadline' => ($values['deadline'] ?? '') ?: null,
                ]);
                $project->mainData()->create($this->normalizeMainData([
                    'custName' => $project->customer, 'component' => $project->product,
                    'partNo' => $values['partNo'] ?? '', 'boardQua' => $project->material, 'remark' => $project->description,
                ], $code));
                $project->workflow()->create([
                    'preparation_type' => 'converting', 'converting_route' => 'by_production',
                    'production_order' => $kind, 'stage' => $stage, 'current_stage' => 'preparation',
                    'current_process' => $display[0], 'current_status' => 'waiting', 'progress' => $display[3],
                    'display_process' => $display[0], 'display_status' => $display[1], 'display_tone' => $display[2],
                    'display_progress' => $display[3], 'updated_at' => now(),
                ]);
                DB::table('project_preparation_selections')->insert(['project_id' => $id, 'kind' => $kind, 'selected_at' => now()]);
                DB::table('requirements')->insert([
                    'project_id' => $id, 'kind' => $kind, 'sequence' => 1, 'continued' => $ready,
                    'requirement_type' => $detail['requirementType'], 'status' => $detail['status'],
                    'requested_by' => $detail['requestedBy'], 'supplier' => $detail['supplier'] ?? '',
                    'order_date' => ($detail['orderDate'] ?? '') ?: null, 'expected_date' => ($detail['expectedDate'] ?? '') ?: null,
                    'arrival_date' => ($detail['arrivalDate'] ?? '') ?: null, 'invoice_number' => $detail['invoiceNumber'] ?? '',
                    'price_text' => $detail['price'] ?? '', 'remark' => $detail['remark'] ?? '',
                    'created_at' => now(), 'updated_at' => now(),
                ]);
                $project->history()->create([
                    'process' => 'standalone_'.$kind.'_order', 'status' => $detail['status'], 'occurred_at' => now(),
                    'actor_user_id' => $actor->id, 'actor_name' => $actor->name,
                    'change_summary' => "Standalone $kind order created for {$detail['requirementType']}.", 'remark' => trim($detail['remark'] ?? ''),
                ]);
                if ($ready) $project->history()->create([
                    'process' => $display[0], 'status' => $display[1], 'occurred_at' => now(),
                    'actor_user_id' => $actor->id, 'actor_name' => $actor->name,
                    'change_summary' => "Moved to {$display[0]}.", 'remark' => '',
                ]);
                return $project->load(['mainData','workflow','history']);
            }); }
            catch (\Illuminate\Database\UniqueConstraintViolationException $e) { if ($attempt === 2) throw $e; }
        }
        throw new \RuntimeException('Project number allocation failed');
    }

    private function nextCode(): string {
        $prefix = now('Asia/Jakarta')->format('ym');
        $codes = Project::where('project_no', 'like', "$prefix%") ->pluck('project_no');
        $max = 0;
        foreach ($codes as $code) if (preg_match('/^'.preg_quote($prefix, '/').'([0-9]{3})$/', $code, $m)) $max = max($max, (int) $m[1]);
        if ($max >= 999) throw ValidationException::withMessages(['projectNo' => ['Monthly sequence exhausted.']]);
        return $prefix.str_pad((string) ($max + 1), 3, '0', STR_PAD_LEFT);
    }

    private function createOnce(array $input, User $actor, bool $draft = false): Project {
        $code = $this->nextCode();
        $source = null; $root = $code; $version = 0;
        if ($input['entryType'] === 'version_up') {
            $source = Project::where('project_no', $input['previousProjectCode'])->first();
            $root = $source?->root_project_no ?? $input['previousProjectCode'];
            $version = (int) Project::where('root_project_no', $root)->max('version_number') + 1;
        }
        $main = $this->normalizeMainData($input['mainData'], $code);
        $stage = ! $draft && $input['preparationType'] === 'offset' ? 'offset-prepress' : 'order';
        $displayProcess = $draft ? 'Import Draft' : ($stage === 'offset-prepress' ? 'Prepress' : ($version ? "Version Up $version" : 'New Project'));
        $displayStatus = $draft ? 'Draft' : ($stage === 'offset-prepress' ? 'Waiting for Prepress' : 'New');
        $progress = $stage === 'offset-prepress' ? 62 : 0;
        $project = Project::create([
            'id' => (string) Str::uuid(), 'project_no' => $code, 'entry_type' => $input['entryType'], 'lock_version' => 0,
            'root_project_no' => $root, 'source_project_no' => $source?->project_no ?? ($input['entryType'] === 'version_up' ? $input['previousProjectCode'] : null),
            'source_project_id' => $source?->id, 'version_number' => $version,
            'customer' => $main['cust_name'] ?: '-', 'product' => $main['component'] ?: '-',
            'description' => $main['remark'] ?: '-', 'material' => trim($main['board_qua'].' / '.$main['cor_flut'], ' /') ?: '-',
            'pic' => $input['pic'] ?: '-', 'project_date' => $input['projectDate'] ?: null,
            'deadline' => $input['deadline'] ?: null,
        ]);
        $project->mainData()->create($main);
        $project->workflow()->create([
            'preparation_type' => $input['preparationType'] ?: null, 'converting_route' => $input['preparationType'] === 'converting' ? ($input['convertingRoute'] ?: null) : null,
            'stage' => $stage, 'current_stage' => $stage === 'order' ? 'order' : 'preparation',
            'current_process' => $draft ? 'bulk_import_draft' : ($stage === 'order' ? ($version ? "version_up_$version" : 'new_project') : $displayProcess),
            'current_status' => $draft ? 'draft' : ($stage === 'order' ? 'new' : 'waiting'), 'progress' => $progress,
            'display_process' => $displayProcess, 'display_status' => $displayStatus, 'display_tone' => 'info', 'display_progress' => $progress,
            'drawing_link' => $input['drawingLink'] ?: null, 'updated_at' => now(),
        ]);
        $project->history()->create([
            'process' => $draft ? 'bulk_import_draft' : ($version ? 'version_up' : 'new_project'), 'status' => $draft ? 'draft' : 'new', 'occurred_at' => now(),
            'actor_user_id' => $actor->id, 'actor_name' => $actor->name,
            'change_summary' => $draft ? 'Project imported as Draft.' : ($version ? "Version Up $version created from {$project->source_project_no}." : 'New project created.'),
            'remark' => $main['remark'],
        ]);
        if ($stage === 'offset-prepress') $project->history()->create([
            'process' => 'Prepress', 'status' => 'Waiting for Prepress', 'occurred_at' => now(),
            'actor_name' => 'System', 'change_summary' => 'Automatically routed to Prepress after project creation.', 'remark' => '',
        ]);
        return $project->load(['mainData','workflow','history']);
    }

    public function normalizeMainData(array $input, string $code): array {
        $result = [];
        foreach (self::COMMON as $key) {
            $column = $key === 'set' ? 'set_value' : Str::snake($key);
            $value = $input[$key] ?? '';
            if (! is_string($value) || strlen($value) > 255) throw ValidationException::withMessages(["mainData.$key" => ['Invalid value.']]);
            $result[$column] = $value;
        }
        $result['mc_no'] = trim($result['mc_no']) ?: $code;
        foreach (self::OPTIONAL as $key) {
            $isBoardLayer = in_array($key, array_slice(self::OPTIONAL, 0, 8), true);
            $value = $input[$key] ?? ($isBoardLayer ? '' : null);
            if ($value !== null && (! is_string($value) || strlen($value) > 255)) throw ValidationException::withMessages(["mainData.$key" => ['Invalid value.']]);
            if ($isBoardLayer && $value !== null) $value = preg_replace_callback('/^(\s*)([a-z])/', fn ($match) => $match[1].strtoupper($match[2]), $value);
            $result[Str::snake($key)] = $value;
        }
        $result['remark'] = is_string($input['remark'] ?? null) ? $input['remark'] : null;
        return $result;
    }
}
