<?php
namespace App\Services;

use App\Models\Project;
use Illuminate\Support\Facades\DB;

class OffsetProjection {
    public function project(Project $project): array {
        $id = $project->id;
        $spks = DB::table('offset_spks')->where('project_id', $id)->orderBy('created_at')->get()->map(fn ($r) => [
            'id' => $r->id, 'customer' => $r->customer, 'productName' => $r->product_name, 'fgQuantity' => $r->fg_quantity,
            'paperType' => $r->paper_type, 'grammage' => $r->grammage, 'planoSize' => $r->plano_size, 'up' => $r->up_value,
            'waste' => $r->waste, 'planoSheets' => $r->plano_sheets, 'colors' => $r->colors, 'machine' => $r->machine,
            'finishing' => $r->finishing, 'deadline' => $r->deadline ?? '', 'remark' => $r->remark ?? '',
            'status' => $r->status, 'createdAt' => \Carbon\Carbon::parse($r->created_at)->toIso8601String(),
        ])->all();
        $prepress = DB::table('offset_prepress')->where('project_id', $id)->first();
        $prepressValue = $prepress ? [
            'noJoPnCode' => $prepress->no_jo_pn_code, 'idPlate' => $prepress->id_plate, 'plateType' => $prepress->plate_type,
            'fgQuantity' => $prepress->fg_quantity, 'proofColor' => $prepress->proof_color, 'plot' => $prepress->plot,
            'plate' => $prepress->plate, 'ink' => $prepress->ink, 'remark' => $prepress->remark ?? '',
            'recordedAt' => \Carbon\Carbon::parse($prepress->recorded_at)->toIso8601String(), 'updatedBy' => $prepress->updated_by_name,
        ] : null;
        $plan = DB::table('offset_preparation_plans')->where('project_id', $id)->first();
        $branches = DB::table('offset_preparation_branches')->where('project_id', $id)->get()->keyBy('kind');
        $draftToolingId = isset($branches['tooling']) && $branches['tooling']->state === 'draft' ? $branches['tooling']->draft_tooling_id : null;
        $tooling = DB::table('offset_tooling_records')->where('project_id', $id)->orderBy('recorded_at')->get()
            ->reject(fn ($r) => $r->id === $draftToolingId && $r->id !== $project->active_offset_tooling_id)
            ->map(fn ($r) => $this->tooling($r))->values()->all();
        $draft = isset($branches['tooling']) && $branches['tooling']->draft_tooling_id
            ? DB::table('offset_tooling_records')->where('id', $branches['tooling']->draft_tooling_id)->first() : null;
        $planValue = $plan ? [
            'projectId' => $id, 'material' => ['state' => $branches['material']->state ?? 'draft'],
            ...($branches->has('tooling') ? ['tooling' => ['state' => $branches['tooling']->state,
                ...($draft ? ['draft' => array_diff_key($this->tooling($draft, false), array_flip(['recordedAt','updatedBy']))] : [])]] : []),
            ...($branches->has('varnish') ? ['varnish' => ['state' => $branches['varnish']->state]] : []),
            'remark' => $plan->remark ?? '', 'updatedAt' => \Carbon\Carbon::parse($plan->updated_at)->toIso8601String(),
            'updatedBy' => $plan->updated_by_name,
        ] : null;
        $submissions = DB::table('offset_branch_submissions')->where('project_id', $id)->orderBy('created_at')->get()->map(fn ($r) => [
            'id' => $r->id, 'projectId' => $id, 'kind' => $r->kind, 'state' => $r->state,
            'createdAt' => \Carbon\Carbon::parse($r->created_at)->toIso8601String(),
            'updatedAt' => \Carbon\Carbon::parse($r->updated_at)->toIso8601String(), 'updatedBy' => $r->updated_by_name,
        ])->all();
        $progress = [];
        foreach (DB::table('offset_preparation_progress')->where('project_id', $id)->get() as $r) {
            $progress[$r->step] = ['revision' => $r->revision];
            if ($r->completed_at && $r->fingerprint) $progress[$r->step]['completion'] = [
                'actor' => $r->completed_by_name,
                'timestamp' => \Carbon\Carbon::parse($r->completed_at)->toIso8601String(),
                'fingerprint' => $r->fingerprint,
            ];
        }
        $varnish = DB::table('offset_varnish')->where('project_id', $id)->first();
        $varnishValue = $varnish ? [
            'status' => $varnish->status, 'remark' => $varnish->remark ?? '', 'revision' => $varnish->revision,
            'updatedAt' => \Carbon\Carbon::parse($varnish->updated_at)->toIso8601String(), 'updatedBy' => $varnish->updated_by_name,
            ...($varnish->completed_at ? ['completion' => ['actor' => $varnish->completed_by_name,
                'timestamp' => \Carbon\Carbon::parse($varnish->completed_at)->toIso8601String(), 'fingerprint' => $varnish->fingerprint]] : []),
        ] : null;
        $printing = DB::table('offset_printing')->where('project_id', $id)->first();
        return [
            'offsetSpks' => $spks, 'offsetPrepress' => $prepressValue, 'offsetToolingRecords' => $tooling,
            'offsetToolingId' => $project->active_offset_tooling_id, 'offsetPreparationPlan' => $planValue,
            'offsetPreparationRecords' => $submissions, 'offsetPreparationProgress' => $progress,
            'offsetVarnish' => $varnishValue,
            'offsetPrinting' => $printing ? ['statuses' => ['printing' => $printing->printing_status, 'glue' => $printing->glue_status,
                'finishing' => $printing->finishing_status, 'diecut' => $printing->diecut_status], 'notes' => $printing->notes ?? '',
                'recordedAt' => \Carbon\Carbon::parse($printing->recorded_at)->toIso8601String(), 'updatedBy' => $printing->updated_by_name] : null,
        ];
    }
    public function tooling(object $r, bool $withId = true): array {
        return [
            ...($withId ? ['id' => $r->id] : []), 'mcNo' => $r->mc_no, 'status' => $r->status,
            'grammage' => $r->grammage, 'priority' => $r->priority, 'machine' => $r->machine,
            'orderDate' => $r->order_date ?? '', 'expectedDate' => $r->expected_date ?? '', 'receivedDate' => $r->received_date ?? '',
            'supplier' => $r->supplier, 'invoiceNumber' => $r->invoice_number, 'price' => $r->price_text,
            'remark' => $r->remark ?? '',
            ...($r->open_width !== null ? ['openWidth' => $r->open_width] : []),
            ...($r->open_length !== null ? ['openLength' => $r->open_length] : []),
            'recordedAt' => \Carbon\Carbon::parse($r->recorded_at)->toIso8601String(), 'updatedBy' => $r->updated_by_name,
        ];
    }
}
