<?php
namespace App\Http\Controllers;
use App\Models\BoardType;
use App\Services\AuditWriter;
use App\Support\ApiResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class BoardTypeController extends Controller {
    private function output(BoardType $board): array {
        return ['id' => $board->id, 'name' => $board->name, 'category' => $board->category, 'fluteType' => $board->flute_type, 'status' => $board->status];
    }
    public function index() { return ApiResponse::success(['boardTypes' => BoardType::orderBy('created_at', 'desc')->get()->map(fn ($b) => $this->output($b))->all()]); }
    private function validateData(Request $request, ?BoardType $board = null): array {
        $request->merge(['name' => trim((string) $request->input('name')), 'fluteType' => trim((string) $request->input('fluteType'))]);
        $data = $request->validate(['name' => ['required', 'string', 'max:160', Rule::unique('board_types', 'name')->ignore($board?->id)],
            'category' => ['required', Rule::in(['Single Wall', 'Double Wall', 'Duplex/Paperboard'])], 'fluteType' => 'nullable|string|max:80']);
        $data['name'] = trim($data['name']);
        $data['flute_type'] = $data['category'] === 'Duplex/Paperboard' ? '' : strtoupper(trim($data['fluteType'] ?? ''));
        if ($data['name'] === '' || ($data['category'] !== 'Duplex/Paperboard' && $data['flute_type'] === '')) throw \Illuminate\Validation\ValidationException::withMessages(['fluteType' => ['Name and flute type are required.']]);
        unset($data['fluteType']);
        return $data;
    }
    public function store(Request $request, AuditWriter $audit) {
        $data = $this->validateData($request);
        $board = DB::transaction(function () use ($request, $data, $audit) {
            $board = BoardType::create([...$data, 'id' => (string) Str::uuid(), 'status' => 'Active']);
            $audit->write($request->user(), 'board_type', $board->id, 'created', ['category' => $board->category]);
            return $board;
        });
        return ApiResponse::success(['boardType' => $this->output($board)], 201);
    }
    public function update(Request $request, BoardType $boardType, AuditWriter $audit) {
        $data = $this->validateData($request, $boardType);
        DB::transaction(function () use ($request, $boardType, $data, $audit) {
            $boardType->update($data);
            $audit->write($request->user(), 'board_type', $boardType->id, 'updated', ['category' => $boardType->category]);
        });
        return ApiResponse::success(['boardType' => $this->output($boardType)]);
    }
    public function destroy(Request $request, BoardType $boardType, AuditWriter $audit) {
        DB::transaction(function () use ($request, $boardType, $audit) {
            $boardType->update(['status' => 'Inactive']);
            $audit->write($request->user(), 'board_type', $boardType->id, 'deactivated');
        });
        return ApiResponse::success(['boardType' => $this->output($boardType)]);
    }
}
