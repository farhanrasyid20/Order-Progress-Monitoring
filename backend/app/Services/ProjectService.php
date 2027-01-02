<?php
namespace App\Services;

use App\Models\Project;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ProjectService {
    public const PREPRESS_HANDOFF_SUMMARY = 'Automatically routed to Prepress after project creation.';
    private const COMMON = ['mcNo','component','custName','partNo','partNo2','set','sub','singDoub','width','length','dieCutSht','boardQua','corFlut','creaseL','creaseW','slotting','iSizeL','iSizeW','iSizeH','printing','colours','dispFlag','unit','manfJoin1','manfJoin2','weight','assembly','colour2','colour3','colour4','colour5','finishing','fgWeight'];
    private const OPTIONAL = ['liner1','fluting1','liner2','middleLiner','fluting2','liner3','paperboardType','paperboardGsm','fgQuantity','imposition','grammage','printingSide','printingMachine','varnish','lamination','coatingSide','specialEffect','pantoneCount','specialColourCount','emboss','deboss','hotprint','spotUv'];

    public static function importMainFields(): array { return array_values(array_unique([...self::COMMON, ...self::OPTIONAL, 'remark'])); }

    public function validateFormMainData(array $mainData, string $preparationType): void {
        if (! is_string($mainData['custName'] ?? null) || trim($mainData['custName']) === '') throw ValidationException::withMessages(['mainData.custName' => ['Customer Name is required.']]);
        if ($preparationType === 'converting' && (! is_string($mainData['component'] ?? null) || trim($mainData['component']) === '')) throw ValidationException::withMessages(['mainData.component' => ['Component is required.']]);
    }

    public function create(array $input, User $actor): Project {
        return $this->createWithMode($input, $actor);
    }

    public function createImportedDraft(array $input, User $actor): Project {
        return $this->createWithMode($input, $actor, true);
    }

    public function createManualDraft(array $input, User $actor): Project {
        return $this->createWithMode($input, $actor, true, 'manual');
    }

    private function createWithMode(array $input, User $actor, bool $draft = false, string $source = 'import'): Project {
        return app(NewProjectIdentity::class)->runLocked(function () use ($input, $actor, $draft, $source) {
            for ($attempt = 0; $attempt < 3; $attempt++) {
                try { return DB::transaction(fn () => $this->createOnce($input, $actor, $draft, $source)); }
                catch (\Illuminate\Database\UniqueConstraintViolationException $e) { if ($attempt === 2) throw $e; }
            }
            throw new \RuntimeException('Project number allocation failed');
        });
    }

    public function initialWorkflowState(string $type, int $version = 0): array {
        $offset = $type === 'offset';
        return [
            'stage' => $offset ? 'offset-prepress' : 'order',
            'current_stage' => $offset ? 'preparation' : 'order',
            'current_process' => $offset ? 'Prepress' : ($version ? "version_up_$version" : 'new_project'),
            'current_status' => $offset ? 'waiting' : 'new',
            'progress' => $offset ? 62 : 0,
            'display_process' => $offset ? 'Prepress' : ($version ? 'Version Up' : 'New Project'),
            'display_status' => $offset ? 'Waiting for Prepress' : ($version ? 'Version Up' : 'New'),
            'display_tone' => 'info',
            'display_progress' => $offset ? 62 : 0,
        ];
    }

    public function seedVersionUpProduction(Project $project, Project $source): void {
        if ($project->workflow->preparation_type !== 'converting' || $project->workflow->converting_route !== 'by_production') return;
        $project->workflow->material_requested = true;
        $project->workflow->production_order = 'tooling';
        $project->workflow->save();
        foreach (['tooling', 'rubber'] as $kind) {
            DB::table('project_preparation_selections')->insertOrIgnore([
                'project_id' => $project->id, 'kind' => $kind, 'selected_at' => now(),
            ]);
            $previous = DB::table('requirements')->where('project_id', $source->id)->where('kind', $kind)
                ->orderByDesc('sequence')->first();
            DB::table('requirements')->insertOrIgnore([
                'project_id' => $project->id, 'kind' => $kind, 'sequence' => 1,
                'continued' => false, 'requirement_type' => $previous->requirement_type ?? '',
                'status' => 'ordered', 'requested_by' => $project->pic === '-' ? '' : $project->pic,
                'supplier' => $previous->supplier ?? '', 'order_date' => null, 'expected_date' => null,
                'arrival_date' => null, 'invoice_number' => '', 'price_text' => '', 'remark' => '',
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    public function createStandalone(string $kind, array $values, bool $continue, User $actor): Project {
        if (! in_array($kind, ['tooling','rubber'], true)) throw ValidationException::withMessages(['kind' => ['Invalid requirement kind.']]);
        $detail = app(ConvertingRequirementRules::class)->validate($values['requirement'] ?? [], $continue, $kind);
        if (! trim($values['customer'] ?? '') || ! trim($values['product'] ?? '')) throw ValidationException::withMessages(['customer' => ['Customer and Product / Component are required.']]);
        return app(NewProjectIdentity::class)->runLocked(function () use ($kind, $values, $continue, $detail, $actor) {
        for ($attempt = 0; $attempt < 3; $attempt++) {
            try { return DB::transaction(function () use ($kind, $values, $continue, $detail, $actor) {
                $code = app(SampleNumberGenerator::class)->next();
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
        });
    }

    private function createOnce(array $input, User $actor, bool $draft = false, string $draftSource = 'import'): Project {
        $code = app(SampleNumberGenerator::class)->next();
        $source = null; $root = $code; $version = 0;
        if ($input['entryType'] === 'version_up') {
            $source = app(VersionUpReference::class)->resolve($input['previousProjectCode']);
            app(VersionUpReference::class)->validateInput($source, $input);
            $root = $source->root_project_no;
            $version = (int) Project::where('root_project_no', $root)->max('version_number') + 1;
        }
        $main = $this->normalizeMainData($input['mainData'], $code);
        if ($input['entryType'] === 'new' && app(NewProjectIdentity::class)->key(
            (string) ($input['mainData']['custName'] ?? ''), (string) ($input['mainData']['partNo'] ?? '')
        ) !== null) app(NewProjectIdentity::class)->assertAvailable($input['mainData']);
        $activeState = $this->initialWorkflowState($input['preparationType'] ?: '', $version);
        $stage = $draft ? 'order' : $activeState['stage'];
        $draftProcess = $draftSource === 'manual' ? 'Manual Draft' : 'Import Draft';
        $draftEvent = $draftSource === 'manual' ? 'manual_project_draft' : 'bulk_import_draft';
        $project = Project::create([
            'id' => (string) Str::uuid(), 'project_no' => $code, 'entry_type' => $input['entryType'], 'lock_version' => 0,
            'root_project_no' => $root, 'source_project_no' => $source?->project_no,
            'source_project_id' => $source?->id, 'version_number' => $version,
            'customer' => $main['cust_name'] ?: '-', 'product' => $main['component'] ?: '-',
            'description' => $main['remark'] ?: '-', 'material' => trim($main['board_qua'].' / '.$main['cor_flut'], ' /') ?: '-',
            'pic' => $input['pic'] ?: '-', 'project_date' => $input['projectDate'] ?: null,
            'deadline' => $input['deadline'] ?: null,
        ]);
        $project->mainData()->create($main);
        $project->workflow()->create([
            'preparation_type' => $input['preparationType'] ?: null, 'converting_route' => $input['preparationType'] === 'converting' ? ($input['convertingRoute'] ?: null) : null,
            ...($draft ? [
                'stage' => 'order', 'current_stage' => 'order', 'current_process' => $draftEvent,
                'current_status' => 'draft', 'progress' => 0,
                'display_process' => $draftProcess, 'display_status' => 'Draft', 'display_tone' => 'info', 'display_progress' => 0,
            ] : $activeState),
            'drawing_link' => $input['drawingLink'] ?: null, 'updated_at' => now(),
        ]);
        if ($source && ! $draft) $this->seedVersionUpProduction($project, $source);
        $project->history()->create([
            'process' => $draft ? $draftEvent : ($version ? 'version_up' : 'new_project'), 'status' => $draft ? 'draft' : ($version ? 'version_up' : 'new'), 'occurred_at' => now(),
            'actor_user_id' => $actor->id, 'actor_name' => $actor->name,
            'change_summary' => $draft ? ($draftSource === 'manual' ? 'Project saved as Draft.' : 'Project imported as Draft.') : ($version ? "Version Up $version created from {$project->source_project_no}." : 'New project created.'),
            'remark' => $main['remark'],
        ]);
        if ($stage === 'offset-prepress') $project->history()->create([
            'process' => 'Prepress', 'status' => 'Waiting for Prepress', 'occurred_at' => now(),
            'actor_name' => 'System', 'change_summary' => self::PREPRESS_HANDOFF_SUMMARY, 'remark' => '',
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
