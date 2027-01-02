<?php

namespace App\Services;

use App\Models\Project;
use Illuminate\Validation\ValidationException;

final class SampleNumberGenerator {
    /** Call inside the project creation transaction and NewProjectIdentity lock. */
    public function next(): string {
        $prefix = 'S'.now('Asia/Jakarta')->format('y');
        $highest = 0;
        foreach (Project::where('project_no', 'like', $prefix.'%')->pluck('project_no') as $code) {
            if (preg_match('/^'.preg_quote($prefix, '/').'([0-9]{4})$/i', $code, $match))
                $highest = max($highest, (int) $match[1]);
        }
        if ($highest >= 9999)
            throw ValidationException::withMessages(['projectNo' => ['Annual Sample Number sequence exhausted.']]);
        return $prefix.str_pad((string) ($highest + 1), 4, '0', STR_PAD_LEFT);
    }
}
