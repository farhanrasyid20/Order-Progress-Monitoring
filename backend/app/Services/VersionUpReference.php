<?php

namespace App\Services;

use App\Models\Project;
use Illuminate\Validation\ValidationException;

class VersionUpReference {
    public function eligible(Project $source): bool {
        $source->loadMissing(['workflow', 'mainData']);
        if ($source->requirement_branch || in_array($source->workflow->current_status, ['draft', 'cancelled'], true)) return false;
        if (! trim($source->mainData->cust_name ?? '') || ! trim($source->mainData->part_no ?? '')) return false;
        if ($source->workflow->preparation_type === 'converting' && ! in_array($source->workflow->converting_route, ['by_design', 'by_production'], true)) return false;
        if (! in_array($source->workflow->preparation_type, ['converting', 'offset'], true)) return false;
        if ($source->entry_type === 'new') return $source->root_project_no === $source->project_no;
        if ($source->entry_type !== 'version_up' || ! $source->source_project_id || $source->version_number < 1) return false;
        $parent = Project::find($source->source_project_id);
        $root = Project::where('project_no', $source->root_project_no)->first();
        return $parent && $root && $parent->root_project_no === $source->root_project_no && $root->entry_type === 'new';
    }

    public function resolve(string $projectNo): Project {
        $source = Project::with(['workflow', 'mainData'])->where('project_no', $projectNo)->first();
        if (! $source || ! $this->eligible($source))
            throw ValidationException::withMessages(['previousProjectCode' => ['Select an eligible active or completed project reference.']]);
        return $source;
    }

    public function validateInput(Project $source, array $input): void {
        $main = $input['mainData'];
        $identity = app(NewProjectIdentity::class);
        if ($identity->key((string) ($main['custName'] ?? ''), (string) ($main['partNo'] ?? '')) !==
            $identity->key($source->mainData->cust_name, $source->mainData->part_no))
            throw ValidationException::withMessages(['mainData.partNo' => ['Customer Name and PartNo must match the reference project.']]);
        if (($input['preparationType'] ?? null) !== $source->workflow->preparation_type ||
            ($input['convertingRoute'] ?: null) !== $source->workflow->converting_route)
            throw ValidationException::withMessages(['preparationType' => ['Preparation Type and Converting Method must match the reference project.']]);
    }
}
