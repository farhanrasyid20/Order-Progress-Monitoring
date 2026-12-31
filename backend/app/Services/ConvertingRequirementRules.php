<?php
namespace App\Services;

use Illuminate\Validation\ValidationException;

class ConvertingRequirementRules {
    public function normalizeStatus(?string $status): string {
        $key = strtolower(trim($status ?? ''));
        return in_array($key, ['', 'not_ordered', 'not ordered', 'needed'], true) ? 'ordered' : (string) $status;
    }
    public function validate(array $values, bool $complete, string $kind): array {
        $status = $this->normalizeStatus($values['status'] ?? null);
        if (! in_array($status, ['ordered','received','cancelled','ready'], true)) $this->fail('status', 'Select a valid Status.');
        if (! trim($values['requirementType'] ?? '') || ! trim($values['requestedBy'] ?? '')) $this->fail('requirementType', 'Requirement Type and Order By / PIC are required.');
        foreach (['orderDate','expectedDate','arrivalDate'] as $field) {
            $date = $values[$field] ?? '';
            if ($date !== '' && (! is_string($date) || ! \DateTimeImmutable::createFromFormat('!Y-m-d', $date) || \DateTimeImmutable::createFromFormat('!Y-m-d', $date)->format('Y-m-d') !== $date)) $this->fail($field, 'Enter a valid date.');
        }
        $price = trim($values['price'] ?? '');
        $amount = preg_replace('/^Rp\s*/i', '', $price);
        if (preg_match('/^[1-9]\d{0,2}(?:\.\d{3})+$/', $amount)) $amount = str_replace('.', '', $amount);
        if ($amount !== '' && ! preg_match('/^(?:\d+(?:\.\d*)?|\.\d+)$/', $amount)) $this->fail('price', 'Enter a valid Price.');
        if ($status === 'ready') {
            if (($values['orderDate'] ?? '') || ($values['expectedDate'] ?? '') || ($values['arrivalDate'] ?? '')) $this->fail('orderDate', "Dates must be empty when $kind is Ready.");
        } elseif ($complete) {
            if ($status !== 'received') $this->fail('status', 'Status must be Received to continue.');
            foreach (['arrivalDate','supplier','invoiceNumber','price'] as $field) if (! trim($values[$field] ?? '')) $this->fail($field, 'Received Date, Supplier / Vendor, Invoice Number, and Price are required.');
        }
        return [...$values, 'status' => $status];
    }
    private function fail(string $field, string $message): never { throw ValidationException::withMessages([$field => [$message]]); }
}
