<?php
namespace App\Services;

use App\Models\Project;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class ProjectActionService {
    private const STAGES = [
        'design-progress' => ['Progress Drawing', 'In Progress', 'info', 28, 'drawing', 'in_progress'],
        'review-approval' => ['Review Drawing Status', 'Waiting for Design Decision', 'warning', 42, 'preparation', 'waiting'],
        'converting-design' => ['Under Design', 'Under Design', 'info', 48, 'preparation', 'in_progress'],
        'converting-production' => ['Under Production', 'Under Production', 'info', 48, 'preparation', 'in_progress'],
        'offset-design' => ['Offset Design', 'Waiting for Offset Design', 'info', 52, 'preparation', 'waiting'],
        'offset-prepress' => ['Prepress', 'Waiting for Prepress', 'info', 62, 'preparation', 'waiting'],
        'sample-progress' => ['Sample Process', 'Sample In Progress', 'info', 85, 'sample', 'in_progress'],
        'material-request' => ['Request Material / Create MI', 'Waiting for Material Request', 'warning', 74, 'preparation', 'waiting'],
        'quality-control' => ['QC Checking', 'Waiting for QC', 'warning', 92, 'closing', 'waiting'],
    ];

    public function act(string $projectId, User $actor, int $expectedVersion, string $action, array $values, AuditWriter $audit): Project {
        return DB::transaction(function () use ($projectId, $actor, $expectedVersion, $action, $values, $audit) {
            $project = Project::with(['workflow','mainData'])->lockForUpdate()->findOrFail($projectId);
            if ($project->lock_version !== $expectedVersion) abort(409, 'Project changed. Reload and try again.');
            if ($project->workflow->stage === 'quality-control' && ! in_array($action, ['qc_advance','qc_revision'], true)) throw ValidationException::withMessages(['stage' => ['This action is unavailable during QC.']]);
            if ($project->workflow->current_status === 'cancelled' || ($project->workflow->current_status === 'completed' && ! in_array($action, ['fa_reactivate','fa_save'], true))) throw ValidationException::withMessages(['project' => ['Project is closed.']]);
            if ($project->workflow->current_status === 'draft' && ! in_array($action, ['draft_save','draft_activate','cancel','drawing_status'], true))
                throw ValidationException::withMessages(['stage' => ['Activate this Draft before starting its workflow.']]);
            $ability = match ($action) {
                'drawing_status', 'submit_drawing' => 'drawing.update',
                'fa_save', 'fa_reactivate' => 'fa.manage',
                'qc_advance', 'sample_submit', 'sample_decision' => 'closing.manage',
                'qc_revision', 'sample_revision' => 'revision.request',
                'save_requirement' => 'requirements.manage',
                'offset_tooling' => 'requirements.manage',
                'preparation', 'incoming_requirement_update', 'design_decision', 'review_advance', 'save_material_request', 'complete_sample_progress',
                'offset_spk', 'offset_plan_draft', 'offset_plan_submit', 'offset_prepress', 'offset_material', 'offset_varnish', 'offset_printing', 'cancel', 'edit', 'draft_save', 'draft_activate' => 'projects.create',
                default => null,
            };
            if (! $ability || Gate::forUser($actor)->denies($ability)) abort(403);
            $events = match ($action) {
                'drawing_status' => $this->drawingStatus($project, $values, $actor),
                'preparation' => $this->preparation($project, $values),
                'incoming_requirement_update' => $this->incomingRequirementUpdate($project, $values),
                'submit_drawing' => $this->submitDrawing($project, $values),
                'design_decision' => $this->designDecision($project, $values),
                'review_advance' => $this->reviewAdvance($project, $values),
                'save_requirement' => $this->saveRequirement($project, $values),
                'save_material_request' => $this->saveMaterialRequest($project, $values),
                'complete_sample_progress' => $this->completeSampleProgress($project, $values),
                'offset_spk', 'offset_plan_draft', 'offset_plan_submit', 'offset_prepress', 'offset_material', 'offset_tooling', 'offset_varnish', 'offset_printing' =>
                    app(OffsetWorkflowService::class)->act($project, $actor, $action, $values),
                'qc_advance', 'qc_revision', 'sample_revision', 'fa_save', 'fa_reactivate', 'sample_submit', 'sample_decision' =>
                    app(ClosingWorkflowService::class)->act($project, $actor, $action, $values),
                'cancel' => $this->cancel($project, $values),
                'edit' => $this->edit($project, $values),
                'draft_save' => $this->edit($project, $values, 'save'),
                'draft_activate' => $this->edit($project, $values, 'activate'),
            };
            if ($events === []) return $project->load(['workflow','mainData','history']);
            $project->workflow->updated_at = now();
            $project->workflow->save();
            $project->lock_version++;
            $project->save();
            foreach ($events as $event) $project->history()->create([
                'process' => $event[0], 'status' => $event[1], 'stage' => $event[4],
                'occurred_at' => now(), 'actor_user_id' => ($event[7] ?? null) === 'System' ? null : $actor->id,
                'actor_name' => $event[7] ?? $actor->name,
                'change_summary' => $event[2], 'remark' => $event[3],
                'pic' => $event[5] ?? null, 'deadline' => $event[6] ?? null,
            ]);
            $audit->write($actor, 'project', $project->id, $action, ['lock_version' => $project->lock_version], $project->id);
            return $project->load(['workflow','mainData','history']);
        });
    }

    private function requireStage(Project $project, array $stages): void {
        if (! in_array($project->workflow->stage, $stages, true)) throw ValidationException::withMessages(['stage' => ['Action is not available at this stage.']]);
    }
    private function transition(Project $project, string $stage): void {
        [$process, $status, $tone, $progress, $currentStage, $currentStatus] = self::STAGES[$stage];
        $workflow = $project->workflow;
        $workflow->stage = $stage; $workflow->current_stage = $currentStage;
        $workflow->current_process = $process; $workflow->current_status = $currentStatus; $workflow->progress = $progress;
        $workflow->display_process = $process; $workflow->display_status = $status; $workflow->display_tone = $tone; $workflow->display_progress = $progress;
        if ($stage === 'quality-control') { $workflow->qc_revision_target = null; $workflow->qc_revision_targets = null; }
    }
    private function transitionEvent(Project $project): array {
        $workflow = $project->workflow;
        return [$workflow->current_process, $workflow->display_status, "Moved to {$workflow->display_process}.", '', null];
    }
    public function resumeAfterDrawing(Project $project): array {
        if (! app(DrawingAvailability::class)->hasActiveFile($project)) return [];
        $stage = $project->workflow->stage;
        if ($project->workflow->preparation_type === 'offset') {
            return app(OffsetWorkflowService::class)->routeAfterDrawing($project);
        }
        if (in_array($stage, ['converting-design','converting-production','tooling-progress','rubber-order-setting','material-request'], true)
            && $this->parallelComplete($project)) {
            $this->transition($project, 'sample-progress');
            return [$this->transitionEvent($project)];
        }
        return [];
    }
    private function drawingStatus(Project $project, array $values, User $actor): array {
        $status = $values['status'] ?? null;
        if (! in_array($status, ['no_drawing', 'drawing_available', 'reviewed_by_superior'], true)) throw ValidationException::withMessages(['status' => ['Invalid drawing status.']]);
        $current = $project->workflow->drawing_status ?: ($project->workflow->drawing_link ? 'drawing_available' : 'no_drawing');
        if ($current === $status) return [];
        $project->workflow->drawing_status = $status;
        $label = match ($status) { 'no_drawing' => 'No Drawing', 'drawing_available' => 'Drawing Available', 'reviewed_by_superior' => 'Reviewed by Superior' };
        return [['drawing_status_updated', $status, "Drawing status changed to $label.", 'Updated by '.$actor->name.'.', null]];
    }
    private function preparation(Project $project, array $values): array {
        $this->requireStage($project, ['order']);
        $route = $values['route'] ?? null;
        if (! in_array($route, ['by_design', 'by_production', 'offset'], true)) throw ValidationException::withMessages(['route' => ['Invalid preparation route.']]);
        if ($project->entry_type === 'version_up' && $route !== ($project->workflow->preparation_type === 'offset' ? 'offset' : $project->workflow->converting_route))
            throw ValidationException::withMessages(['route' => ['Version Up must keep its reference preparation route.']]);
        if ($route === 'offset' && ($values['offsetNextPreparation'] ?? null) !== 'prepress') throw ValidationException::withMessages(['offsetNextPreparation' => ['Prepress is required.']]);
        $rules = app(IncomingPreparationRules::class);
        if (! $rules->complete($values)) throw ValidationException::withMessages(['route' => ['Preparation is incomplete.']]);
        $selected = $rules->selections($values);
        if ($route === 'by_production') $selected = ['tooling', 'rubber'];
        else $selected = [];
        if (count(array_diff($selected, ['tooling','rubber'])) || count($selected) > 2) throw ValidationException::withMessages(['preparationOrders' => ['Invalid selection.']]);
        foreach ($selected as $kind) {
            $detail = $values[$kind.'Requirement'] ?? null;
            if ($detail === null) continue;
            if (! is_array($detail)) throw ValidationException::withMessages([$kind.'Requirement' => ['Invalid requirement details.']]);
            if (app(ConvertingRequirementRules::class)->normalizeStatus($detail['status'] ?? null) !== 'ready' && (empty($detail['orderDate']) || empty($detail['expectedDate']))) throw ValidationException::withMessages([$kind.'Requirement' => ['Order Date and Expected Arrival Date are required.']]);
        }
        $workflow = $project->workflow;
        $workflow->preparation_type = $route === 'offset' ? 'offset' : 'converting';
        $workflow->converting_route = $route === 'offset' ? null : $route;
        $workflow->production_order = $selected[0] ?? null;
        $workflow->material_requested = $route === 'offset' ? false : true;
        $workflow->offset_handoff_remark = $route === 'offset' ? trim($values['remark'] ?? '') : $workflow->offset_handoff_remark;
        $events = [['incoming_preparation', 'updated', $rules->label([
            ...$values, 'preparationOrders' => $selected, 'materialRequested' => $route !== 'offset',
        ]), trim($values['remark'] ?? ''), null]];
        foreach ($selected as $kind) {
            DB::table('project_preparation_selections')->insertOrIgnore(['project_id' => $project->id, 'kind' => $kind, 'selected_at' => now()]);
            $detail = $values[$kind.'Requirement'] ?? null;
            if ($detail === null) continue;
            $detail = app(ConvertingRequirementRules::class)->validate($detail, false, $kind);
            $record = DB::table('requirements')->where('project_id', $project->id)->where('kind', $kind)->where('sequence', 1)->first();
            $data = [
                'project_id' => $project->id, 'kind' => $kind, 'sequence' => 1, 'continued' => false,
                'requirement_type' => $detail['requirementType'], 'status' => $detail['status'],
                'requested_by' => $detail['requestedBy'], 'supplier' => $detail['supplier'] ?? '',
                'order_date' => ($detail['orderDate'] ?? '') ?: null, 'expected_date' => ($detail['expectedDate'] ?? '') ?: null,
                'arrival_date' => ($detail['arrivalDate'] ?? '') ?: null, 'invoice_number' => $detail['invoiceNumber'] ?? '',
                'price_text' => $detail['price'] ?? '', 'remark' => $detail['remark'] ?? '',
                'created_at' => now(), 'updated_at' => now(),
            ];
            if ($record) {
                unset($data['created_at']);
                DB::table('requirements')->where('id', $record->id)->update($data);
            }
            else DB::table('requirements')->insert($data);
            $events[] = [$kind.'_requirement', $detail['status'], ucfirst($kind).' requirement added from Incoming Design.', $detail['remark'] ?? '', null];
        }
        $this->transition($project, $route === 'offset' ? 'offset-prepress' : 'design-progress');
        $events[] = $this->transitionEvent($project);
        return $events;
    }
    private function submitDrawing(Project $project, array $values): array {
        $this->requireStage($project, ['design-progress']);
        $source = trim($values['drawingLink'] ?? '');
        $link = $this->normalizeDrawingLink($source);
        if ($link === null) throw ValidationException::withMessages(['drawingLink' => ['A valid drawing link is required.']]);
        $project->workflow->drawing_link = $link;
        $privateLink = rtrim(config('app.url'), '/').'/api/v1/projects/'.rawurlencode($project->id).'/drawing';
        if ($project->workflow->drawing_asset_id && $link !== $privateLink) $project->workflow->drawing_asset_id = null;
        $networkPath = $values['drawingNetworkPath'] ?? (str_starts_with($source, chr(92).chr(92)) ? $source : $project->workflow->drawing_network_path);
        $project->workflow->drawing_network_path = $networkPath;
        $project->workflow->drawing_file_name = trim($values['drawingFileName'] ?? '') ?: (rawurldecode(basename(str_replace('\\', '/', $networkPath ?: $source))) ?: $project->workflow->drawing_file_name);
        $project->workflow->design_decision = null;
        $project->pic = $values['pic'] ?? $project->pic;
        if (isset($values['deadline'])) $project->deadline = $values['deadline'];
        $this->transition($project, 'review-approval');
        return [
            ['drawing_submitted', 'waiting', 'Drawing link submitted for design decision.', trim($values['notes'] ?? ''), null],
            $this->transitionEvent($project),
        ];
    }
    private function incomingRequirementUpdate(Project $project, array $values): array {
        $this->requireStage($project, ['design-progress','review-approval']);
        $kind = $values['kind'] ?? null;
        if (! in_array($kind, ['tooling','rubber'], true) || $project->workflow->preparation_type !== 'converting' || $project->workflow->converting_route !== 'by_production') throw ValidationException::withMessages(['kind' => ['Requirement is not available.']]);
        if (! DB::table('project_preparation_selections')->where('project_id', $project->id)->where('kind', $kind)->exists()) throw ValidationException::withMessages(['kind' => ['Requirement is not selected.']]);
        $record = DB::table('requirements')->where('project_id', $project->id)->where('kind', $kind)->orderByDesc('sequence')->first();
        if ($record && $record->continued) throw ValidationException::withMessages(['kind' => ['This record has already been completed and can no longer be edited.']]);
        if (array_key_exists('snapshot', $values)) {
            $current = $record ? [
                'sequence' => $record->sequence, 'continued' => (bool) $record->continued,
                'requirementType' => $record->requirement_type, 'status' => $record->status,
                'requestedBy' => $record->requested_by, 'supplier' => $record->supplier,
                'orderDate' => $record->order_date, 'expectedDate' => $record->expected_date,
                'arrivalDate' => $record->arrival_date, 'invoiceNumber' => $record->invoice_number,
                'price' => $record->price_text, 'remark' => $record->remark ?? '',
            ] : null;
            $snapshot = json_decode($values['snapshot'] ?? '', true);
            if (! is_string($values['snapshot']) || json_last_error() !== JSON_ERROR_NONE || $snapshot !== $current) abort(409, 'This order changed. Reopen Details and try again.');
        }
        $detail = app(ConvertingRequirementRules::class)->validate($values['detail'] ?? [], false, $kind);
        $data = [
            'requirement_type' => $detail['requirementType'], 'status' => $detail['status'],
            'requested_by' => $detail['requestedBy'], 'supplier' => $detail['supplier'] ?? '',
            'order_date' => ($detail['orderDate'] ?? '') ?: null, 'expected_date' => ($detail['expectedDate'] ?? '') ?: null,
            'arrival_date' => ($detail['arrivalDate'] ?? '') ?: null, 'invoice_number' => $detail['invoiceNumber'] ?? '',
            'price_text' => $detail['price'] ?? '', 'remark' => $detail['remark'] ?? '', 'continued' => false,
            'updated_at' => now(),
        ];
        if ($record) DB::table('requirements')->where('id', $record->id)->update($data);
        else DB::table('requirements')->insert([...$data, 'project_id' => $project->id, 'kind' => $kind, 'sequence' => 1, 'created_at' => now()]);
        if ($project->workflow->material_requested) {
            $ready = in_array($detail['status'], ['received','ready'], true);
            if ($kind === 'tooling' && ! $project->workflow->tooling_forwarded) $project->workflow->tooling_ready = $ready;
            if ($kind === 'rubber' && ! $project->workflow->rubber_forwarded) $project->workflow->rubber_ready = $ready;
        }
        return [[$kind.'_requirement', $detail['status'], ucfirst($kind).' requirement updated from Incoming Design.', trim($detail['remark'] ?? ''), null]];
    }
    private function normalizeDrawingLink(string $source): ?string {
        if (str_starts_with($source, chr(92).chr(92))) {
            $parts = array_values(array_filter(preg_split('/\\\\+/', ltrim($source, '\\')), fn ($part) => $part !== ''));
            return count($parts) >= 2 ? 'file://'.implode('/', array_map('rawurlencode', $parts)) : null;
        }
        $parts = parse_url($source);
        return $parts && in_array(strtolower($parts['scheme'] ?? ''), ['http','https','file'], true) ? $source : null;
    }
    private function designDecision(Project $project, array $values): array {
        $this->requireStage($project, ['review-approval']);
        if (! $project->workflow->drawing_link && ! $project->workflow->drawing_asset_id)
            throw ValidationException::withMessages(['drawingLink' => ['Drawing is required.']]);
        $decision = $values['decision'] ?? null;
        if (! in_array($decision, ['approve', 'revision'], true)) throw ValidationException::withMessages(['decision' => ['Invalid decision.']]);
        $project->workflow->design_decision = $decision;
        if ($decision === 'revision') {
            $this->transition($project, 'design-progress');
            $project->workflow->display_status = 'Revision';
            $project->workflow->display_tone = 'warning';
        }
        else {
            $selected = DB::table('project_preparation_selections')->where('project_id', $project->id)->exists();
            $stage = $project->workflow->preparation_type === 'offset' ? 'offset-design' :
                ($project->workflow->converting_route === 'by_design' ? 'converting-design' : 'converting-production');
            $this->transition($project, $stage);
        }
        return [
            ['design_decision', $decision === 'approve' ? 'Approve' : 'Revision', $decision === 'approve' ? 'Preparation: Design Approve' : 'Preparation: Design Revision', '', null],
            $this->transitionEvent($project),
        ];
    }
    private function reviewAdvance(Project $project, array $values): array {
        $this->requireStage($project, ['review-approval']);
        if (! $project->workflow->drawing_link && ! $project->workflow->drawing_asset_id) throw ValidationException::withMessages(['drawingLink' => ['Drawing is required.']]);
        $pic = trim($values['pic'] ?? '');
        $description = trim($values['description'] ?? '');
        if ($pic !== '') $project->pic = $pic;
        if ($description !== '') $project->description = $description;
        $selected = DB::table('project_preparation_selections')->where('project_id', $project->id)->exists();
        $stage = $project->workflow->preparation_type === 'offset' ? 'offset-design' :
            ($project->workflow->converting_route === 'by_design' ? 'converting-design' : 'converting-production');
        $event = ['handoff_details_updated', 'updated', 'Task handoff details updated.', $description, 'review-approval', $pic ?: $project->pic, $project->deadline?->format('Y-m-d')];
        $this->transition($project, $stage);
        return [$event, $this->transitionEvent($project)];
    }
    private function parallelPending(Project $project): bool {
        $workflow = $project->workflow;
        return ! $project->requirement_branch && $workflow->preparation_type === 'converting' &&
            in_array($workflow->converting_route, ['by_design','by_production'], true) && (bool) $workflow->material_requested &&
            in_array($workflow->stage, ['design-progress','review-approval','converting-design','converting-production','tooling-progress','rubber-order-setting','material-request'], true);
    }
    private function parallelComplete(Project $project): bool {
        $workflow = $project->workflow;
        if (! $this->parallelPending($project) || ! $workflow->material_ready) return false;
        if ($workflow->converting_route === 'by_design') return true;
        foreach (['tooling', 'rubber'] as $kind) {
            if (! DB::table('project_preparation_selections')->where('project_id', $project->id)->where('kind', $kind)->exists()) return false;
            if ($kind === 'tooling' ? ! ($workflow->tooling_ready && $workflow->tooling_forwarded) : ! ($workflow->rubber_ready && $workflow->rubber_forwarded)) return false;
            $latest = DB::table('requirements')->where('project_id', $project->id)->where('kind', $kind)->orderByDesc('sequence')->first();
            if (! $latest || ! $latest->continued || ! in_array($latest->status, ['received', 'ready'], true)) return false;
        }
        return true;
    }
    private function saveRequirement(Project $project, array $values): array {
        $workflow = $project->workflow;
        $kind = $values['kind'] ?? null;
        if (! in_array($kind, ['tooling','rubber'], true) || $workflow->preparation_type !== 'converting' || $workflow->converting_route !== 'by_production' ||
            ($project->requirement_branch && $project->requirement_branch !== $kind)) throw ValidationException::withMessages(['kind' => ['This requirement is not available.']]);
        if (! DB::table('project_preparation_selections')->where('project_id', $project->id)->where('kind', $kind)->exists()) {
            if (! $this->parallelPending($project)) throw ValidationException::withMessages(['kind' => ['This requirement was not selected.']]);
            DB::table('project_preparation_selections')->insertOrIgnore(['project_id' => $project->id, 'kind' => $kind, 'selected_at' => now()]);
        }
        $previous = DB::table('requirements')->where('project_id', $project->id)->where('kind', $kind)->orderByDesc('sequence')->first();
        $forwardedKey = $kind.'_forwarded'; $readyKey = $kind.'_ready';
        $parallel = $this->parallelPending($project);
        $inQueue = ! in_array($workflow->stage, ['order','design-incoming'], true) && ($parallel || ! $workflow->$forwardedKey);
        $canRepeat = $previous && ! in_array($workflow->stage, ['order','design-incoming','design-progress','review-approval','quality-control','fa-report','submit-sample','sample-completed','order-production','completed'], true);
        $repeat = ($values['saveMode'] ?? 'draft') === 'repeat' && $previous && (! $inQueue || $previous->continued);
        $count = DB::table('requirements')->where('project_id', $project->id)->where('kind', $kind)->count();
        $repeatDraft = $previous && ! $previous->continued && $count > 1 && $canRepeat;
        if ($repeat ? ! $canRepeat : ((! $inQueue && ! $repeatDraft) || ($previous && $previous->continued))) throw ValidationException::withMessages(['kind' => ['This order cannot be edited at its current stage.']]);
        if (array_key_exists('snapshot', $values)) {
            $current = $previous ? [
                'sequence' => $previous->sequence, 'continued' => (bool) $previous->continued,
                'requirementType' => $previous->requirement_type, 'status' => $previous->status,
                'requestedBy' => $previous->requested_by, 'supplier' => $previous->supplier,
                'orderDate' => $previous->order_date, 'expectedDate' => $previous->expected_date,
                'arrivalDate' => $previous->arrival_date, 'invoiceNumber' => $previous->invoice_number,
                'price' => $previous->price_text, 'remark' => $previous->remark ?? '',
            ] : null;
            $snapshot = json_decode($values['snapshot'] ?? '', true);
            if (! is_string($values['snapshot']) || json_last_error() !== JSON_ERROR_NONE || $snapshot !== $current) abort(409, 'This order changed. Reopen the form and try again.');
        }
        $complete = (bool) ($values['continueWorkflow'] ?? false);
        if ($complete && in_array($workflow->stage, ['design-progress','review-approval'], true) && ! $parallel) throw ValidationException::withMessages(['stage' => ['This order cannot continue while drawing review is pending.']]);
        $detail = app(ConvertingRequirementRules::class)->validate($values['detail'] ?? [], $complete, $kind);
        $sequence = $repeat || ! $previous ? (($previous->sequence ?? 0) + 1) : $previous->sequence;
        $data = [
            'requirement_type' => $detail['requirementType'], 'status' => $detail['status'], 'requested_by' => $detail['requestedBy'],
            'supplier' => $detail['supplier'] ?? '', 'order_date' => ($detail['orderDate'] ?? '') ?: null,
            'expected_date' => ($detail['expectedDate'] ?? '') ?: null, 'arrival_date' => ($detail['arrivalDate'] ?? '') ?: null,
            'invoice_number' => $detail['invoiceNumber'] ?? '', 'price_text' => $detail['price'] ?? '',
            'remark' => trim($detail['remark'] ?? ''), 'continued' => $complete, 'updated_at' => now(),
        ];
        if ($previous && ! $repeat) DB::table('requirements')->where('id', $previous->id)->update($data);
        else DB::table('requirements')->insert([...$data, 'project_id' => $project->id, 'kind' => $kind, 'sequence' => $sequence, 'created_at' => now()]);
        $label = ucfirst($kind);
        $events = [[$kind.'_requirement', $detail['status'], "$label order #$sequence ".($complete ? 'completed.' : 'draft saved.'), trim($detail['remark'] ?? ''), null]];
        $continuesInitial = $inQueue && ! $repeat && ! $workflow->$forwardedKey;
        $inConvertingStage = in_array($workflow->stage, ['converting-production','tooling-progress','rubber-order-setting'], true);
        if ($continuesInitial && $parallel) {
            $workflow->$readyKey = in_array($detail['status'], ['received','ready'], true);
            $workflow->$forwardedKey = $complete;
            if ($complete && $this->parallelComplete($project) && app(DrawingAvailability::class)->hasActiveFile($project)) { $this->transition($project, 'sample-progress'); $events[] = $this->transitionEvent($project); }
        } elseif ($continuesInitial && ! in_array($workflow->stage, ['design-progress','review-approval'], true)) {
            if ($complete) {
                $workflow->$readyKey = true; $workflow->$forwardedKey = true;
                if ($inConvertingStage) {
                    if ($project->requirement_branch || $workflow->material_requested) $stage = 'material-request';
                    else {
                        $other = DB::table('project_preparation_selections')->where('project_id', $project->id)->where('kind', $kind === 'tooling' ? 'rubber' : 'tooling')->exists();
                        $otherForwarded = $kind === 'tooling' ? $workflow->rubber_forwarded : $workflow->tooling_forwarded;
                        $stage = $other && ! $otherForwarded ? null : 'sample-progress';
                    }
                    if ($stage === 'sample-progress' && ! app(DrawingAvailability::class)->hasActiveFile($project)) $stage = null;
                    if ($stage) { $this->transition($project, $stage); $events[] = $this->transitionEvent($project); }
                    else $this->requirementDisplay($project, $kind);
                }
            } elseif ($inConvertingStage) $this->requirementDisplay($project, $kind);
        }
        return $events;
    }
    private function requirementDisplay(Project $project, string $kind): void {
        $project->workflow->display_status = ucfirst($kind).' Details Added';
        $project->workflow->display_tone = 'info';
        $project->workflow->current_status = 'in_progress';
    }
    private function saveMaterialRequest(Project $project, array $values): array {
        $workflow = $project->workflow;
        if ($workflow->preparation_type !== 'converting' || in_array($workflow->stage, ['order','design-incoming','quality-control','fa-report','submit-sample','sample-completed','order-production','completed'], true) ||
            (! $this->parallelPending($project) && ! $workflow->material_requested && $workflow->stage !== 'material-request')) throw ValidationException::withMessages(['stage' => ['Material Request is not available.']]);
        $detail = $values['detail'] ?? [];
        $status = $detail['status'] ?? null;
        if (! in_array($status, ['draft','requested','released','received','on_hold'], true)) throw ValidationException::withMessages(['status' => ['Select a valid MI Status.']]);
        $source = $detail['source'] ?? null;
        if ($source !== null && ! in_array($source, ['tooling','rubber'], true)) throw ValidationException::withMessages(['source' => ['Invalid material request source.']]);
        if ($project->requirement_branch && $source && $source !== $project->requirement_branch) throw ValidationException::withMessages(['source' => ['Invalid material request source.']]);
        $date = $detail['requestDate'] ?? '';
        if ($date !== '' && (! is_string($date) || ! \DateTimeImmutable::createFromFormat('!Y-m-d', $date) || \DateTimeImmutable::createFromFormat('!Y-m-d', $date)->format('Y-m-d') !== $date)) throw ValidationException::withMessages(['requestDate' => ['Enter a valid Request Date.']]);
        $mi = trim($detail['miNumber'] ?? '');
        if ($mi === '' || strlen($mi) > 128) throw ValidationException::withMessages(['miNumber' => ['MI Number is required.']]);
        foreach (['requestedBy' => 160, 'material' => 255, 'quantity' => 80, 'unit' => 40, 'remark' => 10000] as $field => $max) {
            if (! is_string($detail[$field] ?? '') || strlen($detail[$field] ?? '') > $max) throw ValidationException::withMessages([$field => ['Invalid value.']]);
        }
        $next = $detail['offsetNextStep'] ?? null;
        if ($next !== null && ! in_array($next, ['tooling_plate','varnish'], true)) throw ValidationException::withMessages(['offsetNextStep' => ['Invalid next step.']]);
        $complete = (bool) ($values['continueWorkflow'] ?? false);
        $parallel = $this->parallelPending($project);
        if ($complete) {
            foreach (['requestedBy','material','quantity','unit'] as $field) {
                if (! trim($detail[$field] ?? '')) throw ValidationException::withMessages([$field => ['This field is required to continue.']]);
            }
            if (! $date) throw ValidationException::withMessages(['requestDate' => ['Request Date is required to continue.']]);
        }
        if ($parallel && $complete && ! in_array($status, ['released','received'], true)) throw ValidationException::withMessages(['status' => ['MI must be Released or Received before continuing.']]);
        $sequence = (int) DB::table('material_requests')->where('project_id', $project->id)->max('sequence') + 1;
        DB::table('material_requests')->insert([
            'project_id' => $project->id, 'sequence' => $sequence, 'source' => $source,
            'offset_next_step' => $next, 'mi_number' => $mi, 'status' => $status,
            'requested_by' => $detail['requestedBy'] ?? '', 'request_date' => $date ?: null,
            'material' => $detail['material'] ?? '', 'quantity_text' => $detail['quantity'] ?? '',
            'unit' => $detail['unit'] ?? '', 'remark' => trim($detail['remark'] ?? ''),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $workflow->material_requested = true;
        if ($complete && $source) $workflow->{'material_forwarded_'.$source} = true;
        $summary = "Material request $mi updated to $status.";
        if ($next) $summary .= ' Next step: '.($next === 'tooling_plate' ? 'Tooling / Plate' : 'Block / Spot Varnish').'.';
        $events = [['material_request', $status, $summary, trim($detail['remark'] ?? ''), null]];
        if ($parallel) {
            $workflow->material_ready = in_array($status, ['released','received'], true) && ($complete || (bool) $workflow->material_ready);
            if ($this->parallelComplete($project) && app(DrawingAvailability::class)->hasActiveFile($project)) { $this->transition($project, 'sample-progress'); $events[] = $this->transitionEvent($project); }
        } elseif ($complete && in_array($workflow->stage, ['converting-design','converting-production','material-request'], true) && app(DrawingAvailability::class)->hasActiveFile($project)) {
            $this->transition($project, 'sample-progress'); $events[] = $this->transitionEvent($project);
        }
        return $events;
    }
    private function completeSampleProgress(Project $project, array $values): array {
        $this->requireStage($project, ['sample-progress']);
        $workflow = $project->workflow;
        if ($workflow->preparation_type !== 'converting') throw ValidationException::withMessages(['stage' => ['Sample Progress is not available.']]);
        if ($workflow->material_requested) {
            if (! $workflow->material_ready) throw ValidationException::withMessages(['material' => ['Material Request is not complete.']]);
            if ($workflow->converting_route === 'by_production') {
                foreach (DB::table('project_preparation_selections')->where('project_id', $project->id)->pluck('kind') as $kind) {
                    if ($kind === 'tooling' ? ! ($workflow->tooling_ready && $workflow->tooling_forwarded) : ! ($workflow->rubber_ready && $workflow->rubber_forwarded)) throw ValidationException::withMessages(['requirements' => ['Preparation is not complete.']]);
                }
            }
        }
        $sample = $values['sample'] ?? [];
        $number = trim($sample['sampleNumber'] ?? '');
        if ($number === '' || strlen($number) > 128) throw ValidationException::withMessages(['sampleNumber' => ['Sample Number is required.']]);
        $notes = trim($sample['notes'] ?? '');
        if (! is_string($sample['notes'] ?? '') || strlen($notes) > 10000) throw ValidationException::withMessages(['notes' => ['Invalid sample note.']]);
        $pic = trim($sample['pic'] ?? $project->pic);
        if ($pic === '' || strlen($pic) > 160) throw ValidationException::withMessages(['pic' => ['Invalid Sample PIC.']]);
        $project->pic = $pic;
        $sequence = (int) DB::table('sample_progress')->where('project_id', $project->id)->max('sequence') + 1;
        DB::table('sample_progress')->insert([
            'project_id' => $project->id, 'sequence' => $sequence, 'pic' => $pic,
            'deadline' => $project->deadline?->format('Y-m-d'), 'sample_number' => $number,
            'notes' => $notes, 'recorded_at' => now(),
        ]);
        $events = [
            ['handoff_details_updated', 'updated', 'Task handoff details updated.', '', 'sample-progress', $pic, $project->deadline?->format('Y-m-d')],
            ['sample_progress', 'completed', "Sample $number completed and sent to QC.", $notes, null],
        ];
        $this->transition($project, 'quality-control');
        $events[] = $this->transitionEvent($project);
        return $events;
    }
    private function cancel(Project $project, array $values): array {
        $reason = trim($values['reason'] ?? '');
        if ($reason === '') throw ValidationException::withMessages(['reason' => ['Reason is required.']]);
        $workflow = $project->workflow;
        $previousStage = $workflow->stage;
        $workflow->stage = 'completed'; $workflow->current_stage = 'completed'; $workflow->current_process = 'project_cancelled'; $workflow->current_status = 'cancelled';
        $workflow->display_process = 'Cancelled Project'; $workflow->display_status = 'Cancelled'; $workflow->display_tone = 'danger';
        return [['project_cancelled', 'cancelled', 'Project cancelled.', $reason, $previousStage]];
    }
    private function edit(Project $project, array $values, ?string $draftAction = null): array {
        if (! isset($values['mainData']) || ! is_array($values['mainData'])) throw ValidationException::withMessages(['mainData' => ['Project data is required.']]);
        if ($draftAction && ($project->workflow->current_status !== 'draft' || $project->workflow->stage !== 'order'))
            throw ValidationException::withMessages(['stage' => ['This project is not an import Draft.']]);
        $type = $values['preparationType'] ?? $project->workflow->preparation_type;
        if ($draftAction && $project->entry_type === 'version_up') {
            $reference = app(VersionUpReference::class)->resolve($project->source_project_no);
            app(VersionUpReference::class)->validateInput($reference, [
                'mainData' => $values['mainData'], 'preparationType' => $type,
                'convertingRoute' => $values['convertingRoute'] ?? '',
            ]);
        }
        if (! in_array($type, $draftAction === 'save' ? [null, '', 'converting','offset'] : ['converting','offset'], true))
            throw ValidationException::withMessages(['preparationType' => ['Select a valid preparation type before activation.']]);
        if ($draftAction === 'activate' && $type === 'converting' && ! in_array($values['convertingRoute'] ?? null, ['by_design','by_production'], true))
            throw ValidationException::withMessages(['convertingRoute' => ['Select a converting method before activation.']]);
        if ($draftAction && ($values['convertingRoute'] ?? '') !== '' && ($type !== 'converting' || ! in_array($values['convertingRoute'], ['by_design','by_production'], true)))
            throw ValidationException::withMessages(['convertingRoute' => ['Invalid converting method.']]);
        if ($project->workflow->stage !== 'order' && $type !== $project->workflow->preparation_type && ($type === 'offset' || $project->workflow->preparation_type === 'offset')) throw ValidationException::withMessages(['preparationType' => ['The preparation type cannot be changed after the project has entered its workflow.']]);
        $main = app(ProjectService::class)->normalizeMainData($values['mainData'], $project->project_no);
        if ($draftAction) {
            $required = $project->workflow->current_process === 'manual_project_draft' ? ['custName', 'component'] : ['mcNo', 'custName', 'component'];
            foreach ($required as $key) if (! is_string($values['mainData'][$key] ?? null) || trim($values['mainData'][$key]) === '')
                throw ValidationException::withMessages(['mainData.'.$key => ["$key is required for this Draft."]]);
        }
        if ($draftAction && $project->entry_type === 'new' && ($draftAction === 'activate' ||
            is_string($values['mainData']['partNo'] ?? null) && trim($values['mainData']['partNo']) !== ''))
            app(NewProjectIdentity::class)->assertAvailable($values['mainData'], $project->id);
        if ($type) app(ProjectService::class)->validateFormMainData($values['mainData'], $type);
        if ($project->workflow->preparation_type === 'offset') {
            $old = $project->mainData->getAttributes();
            $locked = [];
            $offset = app(OffsetWorkflowService::class);
            if (in_array($project->workflow->stage, ['offset-press','quality-control','completed'], true))
                $locked = ['mc_no','board_qua','cor_flut','fg_quantity','imposition','colours','varnish','grammage'];
            else {
                if ($offset->currentCompletion($project, 'prepress')) $locked = array_merge($locked, ['mc_no','board_qua','cor_flut','fg_quantity','imposition','colours','varnish']);
                if ($offset->currentCompletion($project, 'material')) $locked = array_merge($locked, ['board_qua','cor_flut','grammage']);
                if ($offset->currentCompletion($project, 'tooling')) $locked = array_merge($locked, ['mc_no','board_qua','cor_flut','grammage','imposition']);
            }
            foreach (array_unique($locked) as $field) if (($main[$field] ?? '') !== ($old[$field] ?? ''))
                throw ValidationException::withMessages(['mainData.'.$field => ['This Offset field is locked by a completed preparation.']]);
        }
        $project->mainData->fill($main)->save();
        $project->customer = $main['cust_name'] ?: '-';
        $project->product = $main['component'] ?: '-';
        $project->description = $main['remark'] ?: '-';
        $project->material = trim($main['board_qua'].' / '.$main['cor_flut'], ' /') ?: '-';
        $project->pic = ($values['pic'] ?? '') ?: '-';
        $project->project_date = ($values['projectDate'] ?? '') ?: null;
        $project->deadline = ($values['deadline'] ?? '') ?: null;
        $project->workflow->preparation_type = $type ?: null;
        $project->workflow->converting_route = $type === 'converting' ? (($values['convertingRoute'] ?? '') ?: null) : null;
        if ($draftAction === 'activate') {
            $workflow = $project->workflow;
            $workflow->fill(app(ProjectService::class)->initialWorkflowState($type, $project->version_number));
            if ($project->entry_type === 'version_up') app(ProjectService::class)->seedVersionUpProduction($project, $reference);
        }
        if (isset($values['drawingLink']) && trim($values['drawingLink']) !== '') {
            $link = trim($values['drawingLink']);
            $privateLink = rtrim(config('app.url'), '/').'/api/v1/projects/'.rawurlencode($project->id).'/drawing';
            if ($project->workflow->drawing_asset_id && $link !== $privateLink) $project->workflow->drawing_asset_id = null;
            $project->workflow->drawing_link = $link;
        }
        $events = [[ $draftAction === 'activate' ? 'draft_activated' : ($draftAction === 'save' ? 'draft_saved' : 'project_updated'),
            $draftAction === 'activate' ? 'activated' : ($draftAction === 'save' ? 'draft' : 'updated'),
            $draftAction === 'activate' ? 'Project Draft activated.' : ($draftAction === 'save' ? 'Project Draft saved.' : (($values['source'] ?? '') === 'offset-prepress' ? 'Project data edited from Offset Prepress details.' : 'Project data edited from Incoming Design details.')),
            trim($main['remark'] ?? ''), null]];
        if ($draftAction === 'activate' && $type === 'offset') $events[] = [
            'Prepress', 'Waiting for Prepress', ProjectService::PREPRESS_HANDOFF_SUMMARY, '', null, null, null, 'System',
        ];
        return $events;
    }
}
