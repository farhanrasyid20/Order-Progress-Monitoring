<?php
namespace App\Http\Controllers;

use App\Models\Issue;
use App\Services\AuditWriter;
use App\Services\IssuePresenter;
use App\Services\IssueService;
use App\Support\ApiResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class IssueController extends Controller {
    public function index(IssuePresenter $presenter) {
        return ApiResponse::success(['issues' => Issue::with('history')->orderBy('created_at', 'desc')->get()->map(fn ($issue) => $presenter->issue($issue))->all()]);
    }
    public function store(Request $request, IssueService $service, AuditWriter $audit, IssuePresenter $presenter) {
        $values = $this->validated($request);
        $issue = $service->save($values, $request->user(), $audit);
        return ApiResponse::success(['issue' => $presenter->issue($issue)], 201);
    }
    public function update(Request $request, Issue $issue, IssueService $service, AuditWriter $audit, IssuePresenter $presenter) {
        $values = $this->validated($request);
        $values['expectedUpdatedAt'] = $request->validate(['expectedUpdatedAt' => 'required|string'])['expectedUpdatedAt'];
        $updated = $service->save($values, $request->user(), $audit, $issue);
        return ApiResponse::success(['issue' => $presenter->issue($updated)]);
    }
    private function validated(Request $request): array {
        return $request->validate([
            'incomingDesignId' => 'nullable|string|max:128', 'projectCode' => 'nullable|string|max:128',
            'source' => 'nullable|string|max:160', 'partCode' => 'nullable|string|max:128',
            'productDescription' => 'nullable|string|max:255',
            'dateFound' => 'required|date_format:Y-m-d', 'errorDescription' => 'required|string',
            'category' => 'nullable|string|max:100', 'preparedBy' => 'required|string|max:160',
            'foundBy' => 'required|string|max:160', 'action' => 'required|string',
            'targetDate' => 'nullable|date_format:Y-m-d', 'status' => ['required', Rule::in(['Open','Closed'])],
            'dateClosed' => 'nullable|date_format:Y-m-d', 'remark' => 'nullable|string',
        ]);
    }
}
