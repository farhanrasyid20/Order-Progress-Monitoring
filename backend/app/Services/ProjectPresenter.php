<?php
namespace App\Services;

use App\Models\Project;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\DB;

class ProjectPresenter {
    public function orderMainData(Project $project): array {
        $project->loadMissing('mainData');
        $main = [];
        foreach ($project->mainData->getAttributes() as $key => $value) {
            if ($key === 'project_id') continue;
            $main[$key === 'set_value' ? 'set' : Str::camel($key)] = $value ?? '';
        }
        return $main;
    }
    public function materialRequests(Project $project): array {
        return $project->materialRequests()->orderBy('sequence')->get()->map(fn ($row) => [
            'sequence' => $row->sequence, ...($row->source ? ['source' => $row->source] : []),
            ...($row->offset_next_step ? ['offsetNextStep' => $row->offset_next_step] : []),
            'miNumber' => $row->mi_number, 'status' => $row->status, 'requestedBy' => $row->requested_by,
            'requestDate' => $row->request_date?->format('Y-m-d') ?? '', 'material' => $row->material,
            'quantity' => $row->quantity_text, 'unit' => $row->unit, 'remark' => $row->remark ?? '',
        ])->all();
    }
    public function order(Project $project): array {
        $project->loadMissing(['mainData','workflow','history']);
        $main = $this->orderMainData($project);
        $workflow = $project->workflow;
        $selected = \Illuminate\Support\Facades\DB::table('project_preparation_selections')->where('project_id', $project->id)->pluck('kind')->all();
        if (! $project->requirement_branch && $workflow->preparation_type === 'converting' && $workflow->converting_route === 'by_production'
            && ! in_array($workflow->stage, ['sample-progress', 'quality-control', 'fa-report', 'submit-sample', 'sample-completed', 'order-production', 'completed'], true)
            && ! in_array($workflow->current_status, ['draft', 'cancelled', 'completed'], true)) {
            $selected = ['tooling', 'rubber'];
        }
        usort($selected, fn ($a, $b) => ($a === $workflow->production_order ? -1 : 1) <=> ($b === $workflow->production_order ? -1 : 1));
        $requirements = \Illuminate\Support\Facades\DB::table('requirements')->where('project_id', $project->id)->orderBy('sequence')->get();
        $requirementRecords = fn ($kind) => $requirements->where('kind', $kind)->map(fn ($row) => [
            'sequence' => $row->sequence, 'continued' => (bool) $row->continued,
            'requirementType' => $row->requirement_type, 'status' => $row->status,
            'requestedBy' => $row->requested_by, 'supplier' => $row->supplier,
            'orderDate' => $row->order_date, 'expectedDate' => $row->expected_date,
            'arrivalDate' => $row->arrival_date, 'invoiceNumber' => $row->invoice_number,
            'price' => $row->price_text, 'remark' => $row->remark ?? '',
        ])->values()->all();
        $materialRequests = $this->materialRequests($project);
        $sampleProgress = $project->sampleProgress()->orderBy('sequence')->get()->map(fn ($row) => [
            'sequence' => $row->sequence, 'pic' => $row->pic, 'deadline' => $row->deadline?->format('d M Y') ?? '-',
            'sampleNumber' => $row->sample_number, 'notes' => $row->notes ?? '',
            'recordedAt' => $row->recorded_at?->toIso8601String(),
        ])->all();
        $offset = $workflow->preparation_type === 'offset' ? app(OffsetProjection::class)->project($project) : ['offsetSpks' => []];
        if ($workflow->preparation_type === 'offset') {
            $fingerprint = app(OffsetFingerprint::class);
            foreach (['prepress','material','tooling'] as $step) {
                if (! isset($offset['offsetPreparationProgress'][$step]['completion']['fingerprint'])) continue;
                $stored = $offset['offsetPreparationProgress'][$step]['completion']['fingerprint'];
                $source = $fingerprint->of($project, $step);
                if (hash_equals($stored, hash('sha256', $source))) $offset['offsetPreparationProgress'][$step]['completion']['fingerprint'] = $source;
            }
            if (isset($offset['offsetVarnish']['completion']['fingerprint'])) {
                $stored = $offset['offsetVarnish']['completion']['fingerprint'];
                $source = $fingerprint->of($project, 'varnish');
                if (hash_equals($stored, hash('sha256', $source))) $offset['offsetVarnish']['completion']['fingerprint'] = $source;
            }
        }
        $lineage = ['entryType' => $project->entry_type, 'rootProjectNo' => $project->root_project_no,
            'sourceProjectNo' => $project->source_project_no, 'versionNumber' => $project->version_number];
        $fa = DB::table('fa_reports')->where('project_id', $project->id)->first();
        $faFiles = $fa ? DB::table('fa_report_versions as v')->join('fa_report_files as f', 'f.fa_report_version_id', '=', 'v.id')
            ->join('file_assets as a', 'a.id', '=', 'f.file_asset_id')->where('v.project_id', $project->id)
            ->where('v.revision_no', $fa->current_revision)->orderBy('f.position')
            ->get(['f.legacy_attachment_id','a.id','a.original_name','a.size_bytes','a.mime_type'])
            ->map(fn ($row) => ['id' => $row->legacy_attachment_id ?: $row->id, 'assetId' => $row->id,
                'name' => $row->original_name, 'size' => (int) $row->size_bytes, 'mimeType' => $row->mime_type])->all() : [];
        $closing = [
            'finishing' => ['faCompleted' => (bool) $workflow->fa_completed, 'sampleSubmitted' => (bool) $workflow->sample_submitted,
                'faUpdateOnly' => (bool) $workflow->fa_update_only],
            'qcRevisionTarget' => $workflow->qc_revision_target,
            'qcRevisionTargets' => $workflow->qc_revision_targets ?? [],
            'qcRevisions' => DB::table('qc_revisions')->where('project_id', $project->id)->orderBy('occurred_at')->orderBy('id')->get()->map(fn ($row) => [
                'target' => $row->target_stage, 'label' => $row->label, 'date' => $row->occurred_at,
                'user' => $row->actor_name, 'notes' => $row->notes ?? '', 'previousData' => json_decode($row->previous_data_json ?? 'null', true),
                'source' => $row->source,
            ])->all(),
            'sampleSubmissions' => DB::table('sample_submissions')->where('project_id', $project->id)->orderBy('recorded_at')->get()->map(fn ($row) => [
                'submittedDate' => $row->submitted_date, 'recordedAt' => $row->recorded_at,
            ])->all(),
        ];
        if ($fa) $closing['faReport'] = [
            'iibPartCode' => $fa->iib_part_code, 'numberFa' => $fa->number_fa, 'submissionDate' => $fa->submission_date,
            'submissionStatus' => $fa->submission_status, 'pic' => $fa->pic, 'returnStatus' => $fa->return_status,
            'returnDate' => $fa->return_date, 'picCustomer' => $fa->pic_customer, 'notes' => $fa->notes ?? '',
            'attachments' => $faFiles, 'recordedAt' => $fa->recorded_at, 'updatedBy' => $fa->updated_by_name,
        ];
        if ($project->active_sample_file_id) {
            $sampleFile = DB::table('sample_files as s')->join('file_assets as a', 'a.id', '=', 's.file_asset_id')
                ->where('s.id', $project->active_sample_file_id)->where('s.project_id', $project->id)
                ->first(['s.id','s.uploaded_at','s.uploaded_by_name','a.original_name','a.size_bytes','a.mime_type']);
            if ($sampleFile) $closing['sampleAttachment'] = [
                'projectId' => $project->id, 'sampleFileId' => $sampleFile->id,
                'name' => $sampleFile->original_name, 'size' => (int) $sampleFile->size_bytes,
                'mimeType' => $sampleFile->mime_type, 'uploadedAt' => $sampleFile->uploaded_at,
                'uploadedBy' => $sampleFile->uploaded_by_name,
            ];
        }
        return [
            'id' => $project->id, 'no' => $project->project_no, 'lineage' => $lineage,
            'requirementBranch' => $project->requirement_branch, 'sourceProjectId' => $project->source_project_id,
            'mainData' => $main,
            'workflow' => [
                'preparationType' => $workflow->preparation_type, 'convertingRoute' => $workflow->converting_route,
                'preparationOrders' => $selected, 'productionOrder' => $workflow->production_order,
                'materialRequested' => (bool) $workflow->material_requested, 'drawingStatus' => $workflow->drawing_status,
                'toolingReady' => (bool) $workflow->tooling_ready, 'rubberReady' => (bool) $workflow->rubber_ready,
                'toolingForwarded' => (bool) $workflow->tooling_forwarded, 'rubberForwarded' => (bool) $workflow->rubber_forwarded,
                'materialReady' => (bool) $workflow->material_ready,
                'materialForwarded' => ['tooling' => (bool) $workflow->material_forwarded_tooling, 'rubber' => (bool) $workflow->material_forwarded_rubber],
                'currentStage' => $workflow->current_stage, 'currentProcess' => $workflow->current_process,
                'currentStatus' => $workflow->current_status, 'drawingLink' => $workflow->drawing_asset_id
                    ? rtrim(config('app.url'), '/').'/api/v1/projects/'.rawurlencode($project->id).'/drawing'
                    : $workflow->drawing_link,
                'drawingAssetId' => $workflow->drawing_asset_id,
                'drawingAvailable' => app(DrawingAvailability::class)->hasActiveFile($project),
                'drawingNetworkPath' => $workflow->drawing_network_path, 'drawingFileName' => $workflow->drawing_file_name,
                'designDecision' => $workflow->design_decision, 'progress' => $workflow->progress,
                'offsetHandoffRemark' => $workflow->offset_handoff_remark,
            ],
            'toolingOrders' => $requirementRecords('tooling'), 'rubberOrders' => $requirementRecords('rubber'), 'materialRequests' => $materialRequests,
            'sampleProgress' => $sampleProgress,
            ...$closing,
            ...$offset,
            'processHistory' => $project->history->map(fn ($event) => [
                'process' => $event->process, 'status' => $event->status, 'stage' => $event->stage,
                'pic' => $event->pic, 'deadline' => $event->deadline, 'date' => $event->occurred_at?->toIso8601String(),
                'user' => $event->actor_name, 'changeSummary' => $event->change_summary, 'remark' => $event->remark ?? '',
                'drawingAssetId' => $event->drawing_asset_id,
            ])->all(),
            'createdAt' => $project->created_at?->toIso8601String(), 'updatedAt' => $project->updated_at?->toIso8601String(),
            'lockVersion' => $project->lock_version,
            'customer' => $project->customer, 'product' => $project->product, 'description' => $project->description,
            'material' => $project->material, 'priority' => $project->priority, 'process' => $workflow->display_process,
            'pic' => $project->pic, 'projectDate' => $project->project_date?->format('d M Y') ?? '-',
            'deadline' => $project->deadline?->format('d M Y') ?? '-', 'status' => $workflow->display_status,
            'tone' => $workflow->display_tone, 'stage' => $workflow->stage, 'progress' => $workflow->display_progress,
        ];
    }
}
