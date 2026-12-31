<?php
namespace Tests\Feature;

use App\Services\ConvertingRequirementRules;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class ConvertingRequirementRulesTest extends TestCase {
    private function values(): array { return ['status' => 'received', 'requirementType' => 'Tool', 'requestedBy' => 'PIC', 'supplier' => 'Vendor', 'orderDate' => '2026-12-01', 'expectedDate' => '2026-12-20', 'arrivalDate' => '2026-12-21', 'invoiceNumber' => 'INV', 'price' => 'Rp 12.000', 'remark' => '']; }
    public function test_status_price_dates_and_completion_gate(): void {
        $rules = new ConvertingRequirementRules();
        $this->assertSame('received', $rules->validate($this->values(), true, 'tooling')['status']);
        $this->assertSame('ordered', $rules->normalizeStatus('needed'));
        $this->assertSame('ready', $rules->validate([...$this->values(), 'status' => 'ready', 'orderDate' => '', 'expectedDate' => '', 'arrivalDate' => ''], false, 'tooling')['status']);
        foreach ([
            [...$this->values(), 'status' => 'ordered'],
            [...$this->values(), 'price' => 'bad'],
            [...$this->values(), 'arrivalDate' => '2026-02-30'],
            [...$this->values(), 'status' => 'ready'],
        ] as $invalid) {
            try { $rules->validate($invalid, true, 'tooling'); $this->fail('Expected validation error'); }
            catch (ValidationException $e) { $this->assertNotEmpty($e->errors()); }
        }
    }
}
