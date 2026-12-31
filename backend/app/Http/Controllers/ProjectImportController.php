<?php

namespace App\Http\Controllers;

use App\Services\AuditWriter;
use App\Services\XlsxProjectImportService;
use App\Support\ApiResponse;
use Illuminate\Http\Request;

class ProjectImportController extends Controller {
    public function schema(XlsxProjectImportService $service) {
        return ApiResponse::success($service->schema());
    }

    public function preview(Request $request, XlsxProjectImportService $service) {
        $data = $request->validate(['file' => 'required|file|max:2048']);
        return ApiResponse::success($service->inspect($data['file'], $request->user()));
    }

    public function store(Request $request, XlsxProjectImportService $service, AuditWriter $audit) {
        $data = $request->validate(['file' => 'required|file|max:2048', 'confirmed' => 'required|accepted',
            'rows' => 'required|array|min:1|max:200', 'rows.*' => 'required|integer|min:2|max:201']);
        // Laravel's integer validation accepts numeric multipart values but does not cast them.
        // Keep the service's strict integer and duplicate checks after normalizing validated rows.
        $rows = array_map(static fn (string|int $row): int => (int) $row, $data['rows']);
        return ApiResponse::success($service->import($data['file'], $request->user(), $rows, $audit), 201);
    }
}
