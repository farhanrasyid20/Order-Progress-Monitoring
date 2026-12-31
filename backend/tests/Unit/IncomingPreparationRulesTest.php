<?php
namespace Tests\Unit;
use App\Services\IncomingPreparationRules;
use PHPUnit\Framework\TestCase;

class IncomingPreparationRulesTest extends TestCase {
    public function test_selection_label_status_and_completion_match_source(): void {
        $rules = new IncomingPreparationRules();
        $none = ['route' => 'by_design', 'materialRequested' => false, 'preparationOrders' => []];
        $this->assertSame([], $rules->selections($none));
        $this->assertSame('Preparation: By Design', $rules->label($none));
        $this->assertSame('Preparation: By Design', $rules->status($none));
        $this->assertTrue($rules->complete($none));
        $both = ['route' => 'by_production', 'materialRequested' => true, 'preparationOrders' => ['tooling','rubber','tooling']];
        $this->assertSame(['tooling','rubber'], $rules->selections($both));
        $this->assertSame('Preparation: By Production -> Preparation: Request Material -> Preparation: Order Tooling -> Preparation: Order Rubber', $rules->label($both));
        $this->assertSame('Preparation: Request Material', $rules->status($both));
        $legacy = ['route' => 'by_production', 'materialRequested' => false, 'productionOrder' => 'tooling_and_rubber'];
        $this->assertSame('Preparation: Order Tooling & Rubber', $rules->status($legacy));
        $offset = ['route' => 'offset', 'materialRequested' => false];
        $this->assertFalse($rules->complete($offset));
        $this->assertTrue($rules->complete([...$offset, 'offsetNextPreparation' => 'prepress']));
        $this->assertSame('Preparation: Order Tooling / Plate', $rules->status($offset));
    }
}
