<?php
namespace App\Services;

use App\Models\Project;

class OffsetFingerprint {
    private const MASTER = [
        'prepress' => ['mcNo','boardQua','corFlut','fgQuantity','imposition','colours','varnish'],
        'material' => ['boardQua','corFlut','grammage'],
        'tooling' => ['mcNo','boardQua','corFlut','grammage','imposition'],
    ];
    public function of(Project $project, string $step, ?string $varnishStatus = null): string {
        $projection = app(OffsetProjection::class)->project($project);
        $main = app(ProjectPresenter::class)->orderMainData($project);
        $branch = collect($projection['offsetPreparationRecords'])->first(fn ($r) => $r['kind'] === $step && $r['state'] === 'submitted');
        if ($step === 'varnish') {
            $values = [$project->id, $branch['id'] ?? null, $branch['createdAt'] ?? null,
                $varnishStatus ?? $projection['offsetVarnish']['status'] ?? 'Waiting'];
            foreach (['varnish','lamination','coatingSide'] as $field) $values[] = trim($main[$field] ?? '');
            return $this->json($values);
        }
        $record = match ($step) {
            'prepress' => $projection['offsetPrepress'],
            'material' => collect(app(ProjectPresenter::class)->materialRequests($project))->last(),
            'tooling' => collect($projection['offsetToolingRecords'])->firstWhere('id', $project->active_offset_tooling_id),
        };
        $recordValues = null;
        if ($record && $step === 'prepress') $recordValues = array_map(fn ($key) => $record[$key] ?? null,
            ['noJoPnCode','idPlate','plateType','fgQuantity','proofColor','plot','plate','ink']);
        if ($record && $step === 'material') $recordValues = array_map(fn ($key) => $record[$key] ?? null,
            ['sequence','miNumber','status','requestDate','material','quantity','unit']);
        if ($record && $step === 'tooling') {
            $recordValues = array_map(fn ($key) => $record[$key] ?? null,
                ['id','mcNo','status','grammage','priority','machine','orderDate','receivedDate','supplier','invoiceNumber','price']);
            if ($record['expectedDate'] ?? '') $recordValues[] = $record['expectedDate'];
        }
        $material = $main['boardQua'] ?: ($project->material === '-' ? '' : $project->material);
        if (! $material) $material = collect(app(ProjectPresenter::class)->materialRequests($project))->last()['material'] ?? '';
        $values = [$project->id, $step === 'prepress' ? null : ($branch['id'] ?? null),
            $step === 'prepress' ? null : ($branch['createdAt'] ?? null), $recordValues,
            $step === 'material' ? $material : null];
        foreach (self::MASTER[$step] as $field) $values[] = trim($main[$field] ?? '');
        return $this->json($values);
    }
    private function json(array $values): string { return json_encode($values, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR); }
}
