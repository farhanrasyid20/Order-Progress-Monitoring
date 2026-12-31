<?php
namespace App\Http\Controllers;

use App\Services\AuditWriter;
use App\Support\ApiResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class OffsetManualToolingController extends Controller {
    public function index() {
        $records = DB::table('offset_tooling_records')->whereNull('project_id')->orderBy('recorded_at')->get()
            ->map(fn ($row) => $this->present($row))->all();
        return ApiResponse::success(['records' => $records]);
    }
    public function store(Request $request, AuditWriter $audit) {
        $values = $this->validateValues($request->all());
        $id = (string) Str::uuid(); $actor = $request->user();
        DB::transaction(function () use ($id, $values, $actor, $audit) {
            DB::table('offset_tooling_records')->insert([...$values, 'id' => $id, 'project_id' => null,
                'recorded_at' => now(), 'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name]);
            $audit->write($actor, 'offset_manual_tooling', $id, 'created');
        });
        return ApiResponse::success(['record' => $this->present(DB::table('offset_tooling_records')->where('id', $id)->first())], 201);
    }
    public function update(Request $request, string $toolingId, AuditWriter $audit) {
        $values = $this->validateValues($request->all());
        $snapshot = $request->input('expectedSnapshot');
        if (! is_string($snapshot)) throw ValidationException::withMessages(['expectedSnapshot' => ['A current record snapshot is required.']]);
        $actor = $request->user();
        $record = DB::transaction(function () use ($toolingId, $values, $snapshot, $actor, $audit) {
            $row = DB::table('offset_tooling_records')->where('id', $toolingId)->whereNull('project_id')->lockForUpdate()->first();
            if (! $row) abort(404);
            if ($snapshot !== json_encode($this->present($row), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)) abort(409, 'Tooling data changed. Reload and try again.');
            DB::table('offset_tooling_records')->where('id', $toolingId)->whereNull('project_id')->update([
                ...$values, 'updated_by_user_id' => $actor->id, 'updated_by_name' => $actor->name,
            ]);
            $audit->write($actor, 'offset_manual_tooling', $toolingId, 'updated');
            return DB::table('offset_tooling_records')->where('id', $toolingId)->first();
        });
        return ApiResponse::success(['record' => $this->present($record)]);
    }
    private function validateValues(array $input): array {
        $status = $input['status'] ?? null;
        if (! in_array($status, ['ordered','received','cancelled','ready'], true)) throw ValidationException::withMessages(['status' => ['Select a Tooling Status.']]);
        $fields = ['mcNo' => 128,'grammage' => 80,'priority' => 12,'machine' => 80,'supplier' => 160,
            'invoiceNumber' => 128,'price' => 80,'remark' => 10000,'customer' => 255,'description' => 10000,
            'material' => 255,'imposition' => 80,'pic' => 160];
        $text = [];
        foreach ($fields as $key => $max) {
            $value = $input[$key] ?? '';
            if (! is_string($value) || mb_strlen($value) > $max) throw ValidationException::withMessages([$key => ['Invalid value.']]);
            $text[$key] = $value;
        }
        $dates = [];
        foreach (['orderDate','expectedDate','receivedDate'] as $key) {
            $date = $input[$key] ?? '';
            if ($date !== '' && (! is_string($date) || ! \DateTimeImmutable::createFromFormat('!Y-m-d', $date) ||
                \DateTimeImmutable::createFromFormat('!Y-m-d', $date)->format('Y-m-d') !== $date)) throw ValidationException::withMessages([$key => ['Enter a valid Tooling date.']]);
            $dates[$key] = $date;
        }
        if ($status === 'ready' && array_filter($dates)) throw ValidationException::withMessages(['status' => ['Dates must be empty when Tooling is Ready.']]);
        if ($dates['orderDate'] && $dates['expectedDate'] && $dates['expectedDate'] < $dates['orderDate']) throw ValidationException::withMessages(['expectedDate' => ['Expected Date must be on or after Order Date.']]);
        $price = trim(preg_replace('/^Rp\s*/i', '', $text['price']));
        if (preg_match('/^[1-9]\d{0,2}(?:\.\d{3})+$/', $price)) $price = str_replace('.', '', $price);
        if ($price !== '' && ! preg_match('/^(?:\d+(?:\.\d*)?|\.\d+)$/', $price)) throw ValidationException::withMessages(['price' => ['Enter a valid Tooling Price.']]);
        return [
            'mc_no' => $text['mcNo'], 'status' => $status, 'grammage' => $text['grammage'], 'priority' => $text['priority'],
            'machine' => $text['machine'], 'order_date' => $dates['orderDate'] ?: null,
            'expected_date' => $dates['expectedDate'] ?: null, 'received_date' => $dates['receivedDate'] ?: null,
            'supplier' => $text['supplier'], 'invoice_number' => $text['invoiceNumber'], 'price_text' => $price,
            'remark' => trim($text['remark']), 'customer' => $text['customer'], 'description' => $text['description'],
            'material' => $text['material'], 'imposition' => $text['imposition'], 'pic' => $text['pic'],
        ];
    }
    private function present(object $r): array {
        return ['id' => $r->id, 'mcNo' => $r->mc_no, 'status' => $r->status, 'grammage' => $r->grammage,
            'priority' => $r->priority, 'machine' => $r->machine, 'orderDate' => $r->order_date ?? '',
            'expectedDate' => $r->expected_date ?? '', 'receivedDate' => $r->received_date ?? '',
            'supplier' => $r->supplier, 'invoiceNumber' => $r->invoice_number, 'price' => $r->price_text,
            'remark' => $r->remark ?? '', 'customer' => $r->customer ?? '', 'description' => $r->description ?? '',
            'material' => $r->material ?? '', 'imposition' => $r->imposition ?? '', 'pic' => $r->pic ?? '',
            'recordedAt' => \Carbon\Carbon::parse($r->recorded_at)->toIso8601String(), 'updatedBy' => $r->updated_by_name];
    }
}
