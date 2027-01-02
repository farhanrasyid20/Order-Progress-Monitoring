<?php
namespace App\Services;

use App\Models\Project;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class OffsetWorkflowService {
    private const ACTIVE = ['offset-prepress','offset-material-request','offset-plate','offset-varnish'];
    private const DISPLAY = [
        'offset-prepress' => ['Prepress','Waiting for Prepress','info',62],
        'offset-material-request' => ['Offset Material / Create MI','Waiting for Offset Material','warning',68],
        'offset-press' => ['Press / Printing','Waiting for Press','info',88],
        'quality-control' => ['QC Checking','Waiting for QC','warning',92],
    ];
    public function act(Project $project, User $actor, string $action, array $values): array {
        if ($project->workflow->preparation_type !== 'offset') $this->error('stage', 'This is not an Offset project.');
        return match ($action) {
            'offset_spk' => $this->spk($project, $actor, $values),
            'offset_plan_draft' => $this->planDraft($project, $actor, $values),
            'offset_plan_submit' => $this->planSubmit($project, $actor, $values),
            'offset_prepress' => $this->prepress($project, $actor, $values),
            'offset_material' => $this->material($project, $actor, $values),
            'offset_tooling' => $this->tooling($project, $actor, $values),
            'offset_varnish' => $this->varnish($project, $actor, $values),
            'offset_printing' => $this->printing($project, $actor, $values),
        };
    }
    private function error(string $field, string $message): never { throw ValidationException::withMessages([$field => [$message]]); }
    private function active(Project $project): void {
        if (! in_array($project->workflow->stage, self::ACTIVE, true) || in_array($project->workflow->current_status, ['cancelled','completed'], true)) $this->error('stage', 'Offset preparation is closed.');
    }
    private function stage(Project $project, string $name): array {
        [$process, $status, $tone, $progress] = self::DISPLAY[$name]; $workflow = $project->workflow;
        $workflow->stage = $name; $workflow->current_stage = $name === 'quality-control' ? 'closing' : 'preparation';
        $workflow->current_process = $process; $workflow->current_status = $name === 'quality-control' ? 'waiting' : 'waiting';
        $workflow->progress = $progress; $workflow->display_process = $process; $workflow->display_status = $status;
        $workflow->display_tone = $tone; $workflow->display_progress = $progress;
        if ($name === 'quality-control') { $workflow->qc_revision_target = null; $workflow->qc_revision_targets = null; }
        $lastSpk = DB::table('offset_spks')->where('project_id', $project->id)->orderByDesc('created_at')->first();
        if ($lastSpk) DB::table('offset_spks')->where('id', $lastSpk->id)->update(['status' => match ($name) {
            'offset-prepress' => 'prepress', 'offset-material-request' => 'material', 'offset-press' => 'press', 'quality-control' => 'qc',
        }]);
        return [$process, $status, "Moved to $process.", '', null];
    }
    private function plan(Project $project): ?object { return DB::table('offset_preparation_plans')->where('project_id', $project->id)->first(); }
    private function branch(Project $project, string $kind): ?object { return DB::table('offset_preparation_branches')->where('project_id', $project->id)->where('kind', $kind)->first(); }
    private function submission(Project $project, string $kind): ?object { return DB::table('offset_branch_submissions')->where('project_id', $project->id)->where('kind', $kind)->first(); }
    private function progress(Project $project, string $step): ?object { return DB::table('offset_preparation_progress')->where('project_id', $project->id)->where('step', $step)->first(); }
    private function completion(Project $project, User $actor, string $step, bool $complete): void {
        $old = $this->progress($project, $step);
        $fingerprint = $complete ? hash('sha256', app(OffsetFingerprint::class)->of($project, $step)) : null;
        DB::table('offset_preparation_progress')->updateOrInsert(['project_id' => $project->id, 'step' => $step], [
            'revision' => ($old->revision ?? 0) + 1, 'completed_at' => $complete ? now() : null,
            'completed_by_user_id' => $complete ? $actor->id : null, 'completed_by_name' => $complete ? $actor->name : null,
            'fingerprint' => $fingerprint,
        ]);
    }
    private function current(Project $project, string $step): bool {
        $progress = $this->progress($project, $step);
        return $progress && $progress->completed_at && $progress->completed_by_name && $progress->fingerprint &&
            hash_equals($progress->fingerprint, hash('sha256', app(OffsetFingerprint::class)->of($project, $step)));
    }
    public function currentCompletion(Project $project, string $step): bool { return $this->current($project, $step); }
    private function readyForPress(Project $project): bool {
        if (! $this->plan($project) || $this->branch($project, 'material')?->state !== 'submitted') return false;
        foreach (['material','tooling','varnish'] as $kind) {
            $branch = $this->branch($project, $kind);
            if ($branch && ($branch->state !== 'submitted' || ! $this->submission($project, $kind))) return false;
        }
        if (! $this->current($project, 'prepress') || ! $this->current($project, 'material')) return false;
        if ($this->branch($project, 'tooling') && ! $this->current($project, 'tooling')) return false;
        if ($this->branch($project, 'varnish')) {
            $varnish = DB::table('offset_varnish')->where('project_id', $project->id)->first();
            if (! $varnish || $varnish->status !== 'received' || ! $varnish->completed_at || ! $varnish->fingerprint ||
                ! hash_equals($varnish->fingerprint, hash('sha256', app(OffsetFingerprint::class)->of($project, 'varnish')))) return false;
        }
        return true;
    }
    private function routePress(Project $project, array $events): array {
        if (! $this->readyForPress($project)) return $events;
        if (! app(DrawingAvailability::class)->hasActiveFile($project)) return $events;
        if ($project->workflow->stage === 'offset-press') return $events;
        $events[] = ['offset_printing_routed','Waiting for Press',
            'Automatically routed to Press / Printing after all required preparations were continued.', '', 'offset-press'];
        $this->stage($project, 'offset-press');
        DB::table('offset_printing')->updateOrInsert(['project_id' => $project->id], [
            'printing_status' => 'Waiting', 'glue_status' => 'Waiting', 'finishing_status' => 'Waiting', 'diecut_status' => 'Waiting',
            'notes' => '', 'recorded_at' => now(), 'updated_by_name' => 'System', 'updated_by_user_id' => null,
        ]);
        return $events;
    }
    public function routeAfterDrawing(Project $project): array {
        if (! in_array($project->workflow->stage, self::ACTIVE, true)) return [];
        return $this->routePress($project, []);
    }
    private function validDate(mixed $value): bool {
        return is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) && \DateTimeImmutable::createFromFormat('!Y-m-d', $value)?->format('Y-m-d') === $value;
    }
    private function requiredString(array $data, string $key, int $max): string {
        $value = $data[$key] ?? null;
        if ($value === null) $value = '';
        if (! is_string($value) || mb_strlen($value) > $max) $this->error($key, "Invalid $key.");
        return $value;
    }
    private function spk(Project $project, User $actor, array $values): array {
        if ($project->workflow->stage !== 'offset-design') $this->error('stage', 'Offset SPK is unavailable at this stage.');
        $detail = $values['detail'] ?? [];
        if (($detail['status'] ?? null) !== 'design_offset') $this->error('status', 'SPK status must be Design Offset.');
        foreach (['fgQuantity','paperType','grammage','planoSize','up','planoSheets','colors','machine','finishing'] as $key)
            if (trim($this->requiredString($detail, $key, 160)) === '') $this->error($key, "$key is required.");
        $deadline = $this->requiredString($detail, 'deadline', 10);
        if (! $this->validDate($deadline)) $this->error('deadline', 'Enter a valid SPK deadline.');
        $sequence = DB::table('offset_spks')->where('project_id', $project->id)->count() + 1;
        $digits = preg_replace('/\D/', '', $project->project_no);
        $projectSuffix = preg_match('/^S[0-9]{6}$/', $project->project_no)
            ? $project->project_no : (substr($digits, -4) ?: '0000');
        $id = 'SPK-'.now('Asia/Jakarta')->year.'-'.$projectSuffix.'-'.str_pad((string) $sequence, 2, '0', STR_PAD_LEFT);
        DB::table('offset_spks')->insert([
            'id' => $id, 'project_id' => $project->id, 'customer' => $detail['customer'] ?? $project->customer,
            'product_name' => $detail['productName'] ?? $project->product,
            'fg_quantity' => $detail['fgQuantity'], 'paper_type' => $detail['paperType'], 'grammage' => $detail['grammage'],
            'plano_size' => $detail['planoSize'], 'up_value' => $detail['up'], 'waste' => $detail['waste'] ?? '',
            'plano_sheets' => $detail['planoSheets'], 'colors' => $detail['colors'], 'machine' => $detail['machine'],
            'finishing' => $detail['finishing'], 'deadline' => $deadline, 'remark' => trim($detail['remark'] ?? ''),
            'status' => 'design_offset', 'created_at' => now(),
        ]);
        $events = [['offset_spk','design_offset','Offset SPK created for '.($detail['productName'] ?? $project->product).'.', trim($detail['remark'] ?? ''), null]];
        if ($values['continueWorkflow'] ?? false) $events[] = $this->stage($project, 'offset-prepress');
        return $events;
    }
    private function planEditable(Project $project): void {
        $this->active($project);
        if ($project->workflow->stage !== 'offset-prepress' || DB::table('offset_branch_submissions')->where('project_id', $project->id)->exists())
            $this->error('stage', 'This preparation plan can no longer be changed.');
    }
    private function toolingData(Project $project, User $actor, array $detail, ?string $id = null): array {
        $status = $detail['status'] ?? null;
        if (! in_array($status, ['ordered','received','cancelled','ready'], true)) $this->error('status', 'Select a Tooling status.');
        $data = ['id' => $id ?? (string) Str::uuid(), 'project_id' => $project->id,
            'mc_no' => $this->requiredString($detail, 'mcNo', 128), 'status' => $status,
            'grammage' => $this->requiredString($detail, 'grammage', 80), 'priority' => $this->requiredString($detail, 'priority', 12),
            'machine' => $this->requiredString($detail, 'machine', 80)];
        if ($data['priority'] && ! in_array($data['priority'], ['Low','Medium','Hard'], true)) $this->error('priority', 'Select a valid Tooling Priority.');
        if ($data['machine'] && ! in_array($data['machine'], ['Auto Haido','Auto Jingya','Baozika','DC Manual','DC TMZ','DC Flat'], true)) $this->error('machine', 'Select a valid Tooling Machine.');
        foreach (['orderDate' => 'order_date','expectedDate' => 'expected_date','receivedDate' => 'received_date'] as $key => $column) {
            $date = $detail[$key] ?? '';
            if ($date !== '' && ! $this->validDate($date)) $this->error($key, 'Enter a valid Tooling date.');
            $data[$column] = $date ?: null;
        }
        if ($status === 'ready' && ($data['order_date'] || $data['expected_date'] || $data['received_date'])) $this->error('status', 'Dates must be empty when Tooling is Ready.');
        if ($data['order_date'] && $data['expected_date'] && $data['expected_date'] < $data['order_date']) $this->error('expectedDate', 'Expected Date must be on or after Order Date.');
        foreach (['supplier' => 160,'invoiceNumber' => 128,'price' => 80,'remark' => 10000] as $key => $max) $this->requiredString($detail, $key, $max);
        $price = trim($detail['price'] ?? '');
        $price = preg_replace('/^Rp\s*/i', '', $price);
        if (preg_match('/^[1-9]\d{0,2}(?:\.\d{3})+$/', $price)) $price = str_replace('.', '', $price);
        if ($price !== '' && ! preg_match('/^(?:\d+(?:\.\d*)?|\.\d+)$/', $price)) $this->error('price', 'Enter a valid Tooling Price.');
        return [...$data, 'supplier' => $detail['supplier'] ?? '', 'invoice_number' => $detail['invoiceNumber'] ?? '',
            'price_text' => $price, 'remark' => trim($detail['remark'] ?? ''),
            'open_width' => $detail['openWidth'] ?? null, 'open_length' => $detail['openLength'] ?? null,
            'recorded_at' => now(), 'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name];
    }
    private function planDraft(Project $project, User $actor, array $values): array {
        $this->planEditable($project);
        $plan = $values['plan'] ?? [];
        if (($plan['material']['state'] ?? null) !== 'draft' ||
            (isset($plan['tooling']) && ($plan['tooling']['state'] ?? null) !== 'draft') ||
            (isset($plan['varnish']) && ($plan['varnish']['state'] ?? null) !== 'draft')) $this->error('plan', 'The plan must be a draft.');
        $remark = $this->requiredString($plan, 'remark', 10000);
        DB::table('offset_preparation_plans')->updateOrInsert(['project_id' => $project->id], [
            'remark' => trim($remark), 'updated_at' => now(), 'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name,
        ]);
        $oldTooling = $this->branch($project, 'tooling');
        foreach (['material','tooling','varnish'] as $kind) {
            if ($kind !== 'material' && ! isset($plan[$kind])) {
                DB::table('offset_preparation_branches')->where('project_id', $project->id)->where('kind', $kind)->delete();
                continue;
            }
            $toolingId = null;
            if ($kind === 'tooling' && isset($plan['tooling']['draft'])) {
                $toolingId = $oldTooling?->draft_tooling_id ?? (string) Str::uuid();
                $data = $this->toolingData($project, $actor, $plan['tooling']['draft'], $toolingId);
                $saved = $oldTooling?->draft_tooling_id ? DB::table('offset_tooling_records')->where('id', $oldTooling->draft_tooling_id)->first() : null;
                if (! $saved && $data['status'] !== 'ready' && (! $data['order_date'] || ! $data['expected_date']))
                    $this->error('tooling', 'Order Date and Expected Date are required.');
                if ($saved && $data['status'] !== 'ready' && (($saved->order_date && $data['order_date'] !== $saved->order_date) ||
                    ($saved->expected_date && $data['expected_date'] !== $saved->expected_date)))
                    $this->error('tooling', 'Saved Tooling dates cannot be changed.');
                if ($saved && trim($data['grammage']) && $data['grammage'] !== $saved->grammage &&
                    ! in_array($data['grammage'], array_map(fn ($n) => "$n gsm", [60,70,80,100,120,150,175,210,230,260,300,310,400]), true))
                    $this->error('grammage', 'Select a valid Tooling Gramatur.');
                DB::table('offset_tooling_records')->updateOrInsert(['id' => $toolingId], $data);
            } elseif ($kind === 'tooling') $toolingId = $oldTooling?->draft_tooling_id;
            DB::table('offset_preparation_branches')->updateOrInsert(['project_id' => $project->id, 'kind' => $kind],
                ['state' => 'draft', 'draft_tooling_id' => $toolingId, 'updated_at' => now()]);
        }
        return [['offset_preparation_plan','draft','Offset preparation plan saved as draft.', trim($remark), 'offset-prepress']];
    }
    private function planSubmit(Project $project, User $actor, array $values): array {
        $this->planEditable($project);
        $rows = $values['rows'] ?? null;
        if (! is_array($rows) || count($rows) !== count(array_unique($rows)) || array_diff($rows, ['tooling','varnish']))
            $this->error('rows', 'Select different preparation orders.');
        if (in_array('tooling', $rows, true) && ! is_array($values['toolingDraft'] ?? null)) $this->error('toolingDraft', 'Save Tooling details before updating preparation.');
        $remark = $this->requiredString($values, 'remark', 10000);
        $this->planDraft($project, $actor, ['plan' => ['material' => ['state' => 'draft'],
            ...(in_array('tooling', $rows, true) ? ['tooling' => ['state' => 'draft', 'draft' => $values['toolingDraft']]] : []),
            ...(in_array('varnish', $rows, true) ? ['varnish' => ['state' => 'draft']] : []), 'remark' => $remark]]);
        foreach (['material', ...$rows] as $kind) {
            DB::table('offset_preparation_branches')->where('project_id', $project->id)->where('kind', $kind)->update(['state' => 'submitted', 'updated_at' => now()]);
            if (! $this->submission($project, $kind)) DB::table('offset_branch_submissions')->insert([
                'id' => 'offset-preparation-'.$project->id.'-'.$kind, 'project_id' => $project->id,
                'kind' => $kind, 'state' => 'submitted', 'created_at' => now(), 'updated_at' => now(),
                'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name,
            ]);
        }
        $tooling = $this->branch($project, 'tooling')?->draft_tooling_id;
        if ($tooling) {
            DB::table('offset_tooling_records')->where('id', $tooling)->update([
                'recorded_at' => now(), 'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name,
            ]);
            $project->active_offset_tooling_id = $tooling; $project->save();
        }
        if (in_array('varnish', $rows, true)) DB::table('offset_varnish')->insert([
            'project_id' => $project->id, 'status' => 'ordered', 'remark' => '', 'revision' => 0,
            'updated_at' => now(), 'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name,
        ]);
        $project->workflow->offset_handoff_remark = trim($remark);
        $events = [['offset_preparation_plan','submitted','Offset Material preparation submitted: '.implode(', ', ['material', ...$rows]).'.', trim($remark), 'offset-prepress']];
        if ($tooling) $events[] = ['offset_tooling','submitted','Offset Tooling / Plate submitted from Prepress.', trim($remark), 'offset-plate'];
        if (in_array('varnish', $rows, true)) $events[] = ['offset_varnish','submitted','Offset Block / Spot Varnish monitoring submitted from Prepress.', trim($remark), 'offset-varnish'];
        $events[] = $this->stage($project, 'offset-material-request');
        return $events;
    }
    private function prepress(Project $project, User $actor, array $values): array {
        $this->active($project);
        if ($this->current($project, 'prepress')) $this->error('stage', 'Prepress is already complete.');
        $detail = $values['detail'] ?? [];
        $mode = $values['saveAction'] ?? null;
        if (! in_array($mode, ['draft','continue'], true)) $this->error('saveAction', 'Select a save action.');
        foreach (['proofColor','plot','plate','ink'] as $key) if (! in_array($detail[$key] ?? '', ['', 'Ready','Waiting'], true)) $this->error($key, 'Select a valid Prepress status.');
        if (! in_array($detail['plateType'] ?? '', ['', 'GTO54','CD102','SM102','SUMITOMO'], true)) $this->error('plateType', 'Select a valid Plate Type.');
        foreach (['idPlate' => 128,'fgQuantity' => 80,'remark' => 10000] as $key => $max) $this->requiredString($detail, $key, $max);
        $qty = trim($detail['fgQuantity'] ?? '');
        if ($qty !== '' && (! ctype_digit($qty) || (int) $qty < 0)) $this->error('fgQuantity', 'Enter a non-negative whole FG Qty.');
        if ($mode === 'continue' && collect(['proofColor','plot','plate','ink'])->contains(fn ($key) => $detail[$key] !== 'Ready'))
            $this->error('status', 'Proof Color, Plot, Plate, and Ink must be Ready to continue.');
        $main = app(ProjectPresenter::class)->orderMainData($project);
        DB::table('offset_prepress')->updateOrInsert(['project_id' => $project->id], [
            'no_jo_pn_code' => $main['mcNo'] ?: ($detail['noJoPnCode'] ?? ''), 'id_plate' => $detail['idPlate'] ?? '',
            'plate_type' => $detail['plateType'] ?? '', 'fg_quantity' => $detail['fgQuantity'] ?? '',
            'proof_color' => $detail['proofColor'] ?? '', 'plot' => $detail['plot'] ?? '', 'plate' => $detail['plate'] ?? '', 'ink' => $detail['ink'] ?? '',
            'remark' => trim($detail['remark'] ?? ''), 'recorded_at' => now(),
            'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name,
        ]);
        $this->completion($project, $actor, 'prepress', $mode === 'continue');
        return $this->routePress($project, [['offset_prepress', $mode === 'continue' ? 'Ready' : 'Waiting',
            'Prepress: '.($mode === 'continue' ? 'Save & Continue.' : 'Save Draft.'), trim($detail['remark'] ?? ''), 'offset-prepress']]);
    }
    private function material(Project $project, User $actor, array $values): array {
        $this->active($project);
        if (! $this->submission($project, 'material') || $this->branch($project, 'material')?->state !== 'submitted')
            $this->error('stage', 'Material branch has not been submitted.');
        if ($this->current($project, 'material')) $this->error('stage', 'Material preparation is already complete.');
        $detail = $values['detail'] ?? []; $mode = $values['saveAction'] ?? null;
        if (! in_array($mode, ['draft','continue'], true)) $this->error('saveAction', 'Select a save action.');
        if (! in_array($detail['status'] ?? null, ['draft','requested','released','received','on_hold'], true)) $this->error('status', 'Select a valid MI Status.');
        foreach (['requestDate' => 10,'quantity' => 80,'unit' => 40,'remark' => 10000] as $key => $max) $this->requiredString($detail, $key, $max);
        if (($detail['requestDate'] ?? '') !== '' && ! $this->validDate($detail['requestDate'])) $this->error('requestDate', 'Enter a valid Request Date.');
        if (trim($detail['quantity'] ?? '') !== '' && ! preg_match('/^(?:\d+(?:\.\d*)?|\.\d+)$/', trim($detail['quantity']))) $this->error('quantity', 'Enter a non-negative Request Quantity.');
        if (! in_array($detail['unit'] ?? '', ['', 'sheet','pcs'], true)) $this->error('unit', 'Select sheet or pcs for Unit.');
        if ($mode === 'continue' && (! ($detail['requestDate'] ?? '') || ! trim($detail['quantity'] ?? '') || ! ($detail['unit'] ?? '') ||
            ! in_array($detail['status'], ['released','received'], true))) $this->error('material', 'Complete MI details and select Released or Received.');
        $last = DB::table('material_requests')->where('project_id', $project->id)->orderByDesc('sequence')->first();
        $main = app(ProjectPresenter::class)->orderMainData($project);
        $material = $main['boardQua'] ?: ($project->material === '-' ? '' : $project->material);
        if (! $material) $material = $last?->material ?? '';
        $data = ['project_id' => $project->id, 'sequence' => $last?->sequence ?? 1,
            'source' => null, 'offset_next_step' => $last?->offset_next_step,
            'mi_number' => $last?->mi_number ?? 'OMI-'.str_replace('#', '-', $project->project_no).'-1',
            'status' => $detail['status'], 'requested_by' => $last?->requested_by ?? ($project->pic === '-' ? '' : $project->pic),
            'request_date' => ($detail['requestDate'] ?? '') ?: null, 'material' => $material,
            'quantity_text' => trim($detail['quantity'] ?? ''), 'unit' => $detail['unit'] ?? '', 'remark' => trim($detail['remark'] ?? ''),
            'updated_at' => now()];
        if ($last) DB::table('material_requests')->where('id', $last->id)->update($data);
        else DB::table('material_requests')->insert([...$data, 'created_at' => now()]);
        $project->workflow->material_requested = true;
        $project->workflow->material_ready = in_array($detail['status'], ['released','received'], true);
        $this->completion($project, $actor, 'material', $mode === 'continue');
        return $this->routePress($project, [['offset_material', $detail['status'],
            'Material / MI: '.($mode === 'continue' ? 'Save & Continue.' : 'Save MI.'), trim($detail['remark'] ?? ''), 'offset-material-request']]);
    }
    private function tooling(Project $project, User $actor, array $values): array {
        $this->active($project);
        $record = DB::table('offset_tooling_records')->where('id', $project->active_offset_tooling_id)->where('project_id', $project->id)->first();
        if (! $record || ! $this->submission($project, 'tooling') || $this->branch($project, 'tooling')?->state !== 'submitted')
            $this->error('stage', 'Tooling branch has not been submitted.');
        if ($this->current($project, 'tooling')) $this->error('stage', 'Tooling preparation is already complete.');
        $mode = $values['saveAction'] ?? null; $detail = $values['detail'] ?? [];
        if (! in_array($mode, ['draft','continue'], true)) $this->error('saveAction', 'Select a save action.');
        $data = $this->toolingData($project, $actor, $detail, $record->id);
        if ($record->order_date && $data['status'] !== 'ready' && $data['order_date'] !== $record->order_date) $this->error('orderDate', 'Saved Tooling dates cannot be changed.');
        if ($record->expected_date && $data['status'] !== 'ready' && $data['expected_date'] !== $record->expected_date) $this->error('expectedDate', 'Saved Tooling dates cannot be changed.');
        if ($mode === 'continue') {
            if (! in_array($data['status'], ['received','ready'], true)) $this->error('status', 'Tooling Status must be Received or Ready.');
            if ($data['status'] === 'received' && (! $data['order_date'] || ! $data['expected_date'] || ! $data['received_date'] ||
                ! trim($data['supplier']) || ! trim($data['invoice_number']) || ! trim($data['price_text']))) $this->error('tooling', 'Complete dates and receipt details.');
            if (! trim($data['mc_no']) || ! trim($data['grammage']) || ! trim($data['machine'])) $this->error('tooling', 'Complete Tooling specifications.');
        }
        $data['recorded_at'] = $record->recorded_at;
        DB::table('offset_tooling_records')->where('id', $record->id)->update($data);
        $this->completion($project, $actor, 'tooling', $mode === 'continue');
        return $this->routePress($project, [['offset_tooling', $data['status'],
            'Tooling / Plate: '.($mode === 'continue' ? 'Save & Continue.' : 'Save Draft.'), $data['remark'], 'offset-plate']]);
    }
    private function varnish(Project $project, User $actor, array $values): array {
        $this->active($project);
        if (! $this->submission($project, 'varnish') || $this->branch($project, 'varnish')?->state !== 'submitted') $this->error('stage', 'Varnish branch has not been submitted.');
        $old = DB::table('offset_varnish')->where('project_id', $project->id)->first();
        if ($old?->completed_at) $this->error('stage', 'Varnish is already complete.');
        $detail = $values['detail'] ?? []; $mode = $values['saveAction'] ?? null;
        if (! in_array($mode, ['draft','continue'], true)) $this->error('saveAction', 'Select a save action.');
        if (! in_array($detail['status'] ?? null, ['ordered','received','cancelled'], true)) $this->error('status', 'Select a Varnish status.');
        $remark = $this->requiredString($detail, 'remark', 10000);
        if ($mode === 'continue' && $detail['status'] !== 'received') $this->error('status', 'Varnish Status must be Received to continue.');
        DB::table('offset_varnish')->where('project_id', $project->id)->update([
            'status' => $detail['status'], 'remark' => trim($remark), 'revision' => ($old?->revision ?? 0) + 1,
            'completed_at' => $mode === 'continue' ? now() : null,
            'completed_by_user_id' => $mode === 'continue' ? $actor->id : null,
            'completed_by_name' => $mode === 'continue' ? $actor->name : null,
            'fingerprint' => $mode === 'continue' ? hash('sha256', app(OffsetFingerprint::class)->of($project, 'varnish', $detail['status'])) : null,
            'updated_at' => now(), 'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name,
        ]);
        return $this->routePress($project, [['offset_varnish', $detail['status'],
            'Offset Block / Spot Varnish: '.($mode === 'continue' ? 'Save & Continue.' : 'Save Draft.'), trim($remark), 'offset-varnish']]);
    }
    private function printing(Project $project, User $actor, array $values): array {
        if ($project->workflow->stage !== 'offset-press' || ! $this->readyForPress($project)) $this->error('stage', 'Press requires valid completion for all selected preparations.');
        $statuses = $values['statuses'] ?? [];
        foreach (['printing','glue','finishing','diecut'] as $key) if (! in_array($statuses[$key] ?? null, ['Waiting','Done'], true)) $this->error($key, 'Select Waiting or Done.');
        $notes = $this->requiredString($values, 'notes', 10000);
        $complete = (bool) ($values['complete'] ?? false);
        if ($complete && in_array('Waiting', $statuses, true)) $this->error('statuses', 'Printing, Glue, Finishing, and Diecut must all be Done.');
        DB::table('offset_printing')->updateOrInsert(['project_id' => $project->id], [
            'printing_status' => $statuses['printing'], 'glue_status' => $statuses['glue'],
            'finishing_status' => $statuses['finishing'], 'diecut_status' => $statuses['diecut'],
            'notes' => trim($notes), 'recorded_at' => now(), 'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name,
        ]);
        if (! $complete) return [['offset_printing','draft','Press / Printing draft saved.', trim($notes), 'offset-press']];
        $project->description = trim($notes);
        $events = [['handoff_details_updated','updated','Task handoff details updated.', trim($notes), 'offset-press', $project->pic, $project->deadline?->format('Y-m-d')]];
        $events[] = $this->stage($project, 'quality-control');
        return $events;
    }
}
