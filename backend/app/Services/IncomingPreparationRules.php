<?php
namespace App\Services;

use Illuminate\Validation\ValidationException;

class IncomingPreparationRules {
    public function selections(array $values): array {
        $legacy = match ($values['productionOrder'] ?? null) {
            'tooling_and_rubber' => ['tooling','rubber'],
            'tooling' => ['tooling'],
            'rubber' => ['rubber'],
            default => [],
        };
        $selected = $values['preparationOrders'] ?? $legacy;
        if (! is_array($selected)) throw ValidationException::withMessages(['preparationOrders' => ['Invalid selection.']]);
        return array_values(array_unique(array_filter($selected, fn ($kind) => in_array($kind, ['tooling','rubber'], true))));
    }
    public function label(array $values): string {
        $route = match ($values['route'] ?? null) {
            'by_design' => 'Preparation: By Design',
            'by_production' => 'Preparation: By Production',
            'offset' => 'Preparation: Offset',
            default => throw ValidationException::withMessages(['route' => ['Invalid route.']]),
        };
        $parts = [$route];
        if ($values['materialRequested'] ?? false) $parts[] = 'Preparation: Request Material';
        foreach ($this->selections($values) as $kind) $parts[] = $kind === 'tooling' ? 'Preparation: Order Tooling' : 'Preparation: Order Rubber';
        return implode(' -> ', $parts);
    }
    public function status(array $values): string {
        if ($values['materialRequested'] ?? false) return 'Preparation: Request Material';
        if (($values['route'] ?? null) === 'offset') return 'Preparation: Order Tooling / Plate';
        $selected = $this->selections($values);
        if (count($selected) === 2) return 'Preparation: Order Tooling & Rubber';
        if (($selected[0] ?? null) === 'tooling') return 'Preparation: Order Tooling';
        if (($selected[0] ?? null) === 'rubber') return 'Preparation: Order Rubber';
        return ($values['route'] ?? null) === 'by_design' ? 'Preparation: By Design' : 'Preparation: By Production';
    }
    public function complete(array $values): bool {
        return ($values['route'] ?? null) === 'offset' ? ($values['offsetNextPreparation'] ?? null) === 'prepress' : (bool) ($values['route'] ?? null);
    }
}
