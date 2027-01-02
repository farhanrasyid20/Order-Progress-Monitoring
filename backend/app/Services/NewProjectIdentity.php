<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class NewProjectIdentity {
    public function key(string $customer, string $partNo): ?string {
        $customer = mb_strtolower(trim(preg_replace('/[\s\p{Z}]+/u', ' ', $customer)));
        $partNo = mb_strtolower(trim(preg_replace('/[\s\p{Z}]+/u', ' ', $partNo)));
        return $customer === '' || $partNo === '' ? null : hash('sha256', $customer."\0".$partNo);
    }

    public function assertAvailable(array $mainData, ?string $exceptProjectId = null): void {
        $customer = $mainData['custName'] ?? null;
        $partNo = $mainData['partNo'] ?? null;
        if (! is_string($customer) || trim($customer) === '')
            throw ValidationException::withMessages(['mainData.custName' => ['Customer Name is required.']]);
        if (! is_string($partNo) || $this->key($customer, $partNo) === null)
            throw ValidationException::withMessages(['mainData.partNo' => ['PartNo is required for New Project.']]);
        $key = $this->key($customer, $partNo);
        if (isset($this->existingKeys($exceptProjectId)[$key]))
            throw ValidationException::withMessages(['mainData.partNo' => ['A project with this Customer Name and PartNo already exists.']]);
    }

    public function existingKeys(?string $exceptProjectId = null): array {
        $keys = [];
        $rows = DB::table('projects as p')->join('project_main_data as m', 'm.project_id', '=', 'p.id')
            ->where('m.part_no', '<>', '')->when($exceptProjectId, fn ($query) => $query->where('p.id', '<>', $exceptProjectId))
            ->get(['m.cust_name', 'm.part_no']);
        foreach ($rows as $row) if ($key = $this->key($row->cust_name, $row->part_no)) $keys[$key] = true;
        return $keys;
    }

    public function runLocked(callable $action): mixed {
        if (DB::connection()->getDriverName() !== 'mysql') return $action();
        $name = 'cots:new-project-identity';
        $lock = DB::selectOne('SELECT GET_LOCK(?, 30) AS acquired', [$name]);
        if ((int) ($lock->acquired ?? 0) !== 1) abort(503, 'Project creation is busy. Try again.');
        try { return $action(); }
        finally { DB::selectOne('SELECT RELEASE_LOCK(?) AS released', [$name]); }
    }
}
