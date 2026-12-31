<?php

use App\Support\ApiResponse;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\UserManagementController;
use App\Http\Controllers\BoardTypeController;
use App\Http\Controllers\ProjectController;
use App\Http\Controllers\ProjectImportController;
use App\Http\Controllers\DrawingController;
use App\Http\Controllers\ClosingAssetController;
use App\Http\Controllers\SampleAssetController;
use App\Http\Controllers\IssueController;
use App\Http\Controllers\OffsetManualToolingController;
use App\Http\Middleware\EnsureActiveUser;
use App\Http\Middleware\EnsureCurrentSession;
use App\Http\Middleware\EnsurePasswordChanged;

Route::get('/health', fn () => ApiResponse::success(['status' => 'ok']))->name('api.v1.health');
Route::post('/auth/login', [AuthController::class, 'login']);
Route::middleware(['auth:sanctum', EnsureActiveUser::class, EnsureCurrentSession::class, EnsurePasswordChanged::class])->group(function () {
    Route::get('/auth/me', [AuthController::class, 'current'])->withoutMiddleware(EnsurePasswordChanged::class);
    Route::post('/auth/logout', [AuthController::class, 'logout'])->withoutMiddleware(EnsurePasswordChanged::class);
    Route::post('/auth/change-password', [AuthController::class, 'changePassword'])->withoutMiddleware(EnsurePasswordChanged::class);
    Route::get('/board-types', [BoardTypeController::class, 'index']);
    Route::get('/projects', [ProjectController::class, 'index'])->middleware('can:projects.read');
    Route::middleware('can:projects.create')->group(function () {
        Route::get('/projects/import/schema', [ProjectImportController::class, 'schema']);
        Route::post('/projects/import/preview', [ProjectImportController::class, 'preview']);
        Route::post('/projects/import', [ProjectImportController::class, 'store']);
    });
    Route::middleware('can:requirements.manage')->group(function () {
        Route::get('/offset/manual-tooling', [OffsetManualToolingController::class, 'index']);
        Route::post('/offset/manual-tooling', [OffsetManualToolingController::class, 'store']);
        Route::put('/offset/manual-tooling/{toolingId}', [OffsetManualToolingController::class, 'update']);
    });
    Route::get('/projects/{project}', [ProjectController::class, 'show'])->middleware('can:projects.read');
    Route::post('/projects', [ProjectController::class, 'store'])->middleware('can:projects.create');
    Route::post('/projects/standalone', [ProjectController::class, 'standalone'])->middleware('can:requirements.manage');
    Route::post('/projects/{project}/actions', [ProjectController::class, 'action']);
    Route::post('/projects/{project}/drawing', [DrawingController::class, 'upload']);
    Route::get('/projects/{project}/drawing', [DrawingController::class, 'download']);
    Route::get('/projects/{project}/drawing-versions', [DrawingController::class, 'versions']);
    Route::get('/projects/{project}/drawings/{assetId}', [DrawingController::class, 'downloadHistorical']);
    Route::get('/projects/{project}/fa-files/{assetId}', [ClosingAssetController::class, 'fa']);
    Route::get('/projects/{project}/fa-versions', [ClosingAssetController::class, 'versions']);
    Route::post('/projects/{project}/sample-file', [SampleAssetController::class, 'upload']);
    Route::get('/projects/{project}/sample-file', [SampleAssetController::class, 'download']);
    Route::get('/projects/{project}/sample-files/{sampleId}', [SampleAssetController::class, 'historical']);
    Route::middleware('can:issues.manage')->group(function () {
        Route::get('/issues', [IssueController::class, 'index']);
        Route::post('/issues', [IssueController::class, 'store']);
        Route::put('/issues/{issue}', [IssueController::class, 'update']);
    });
    Route::middleware('can:users.manage')->group(function () {
        Route::get('/users', [UserManagementController::class, 'index']);
        Route::post('/users', [UserManagementController::class, 'store']);
        Route::put('/users/{user}', [UserManagementController::class, 'update']);
        Route::delete('/users/{user}', [UserManagementController::class, 'destroy']);
        Route::post('/users/{user}/reset-password', [UserManagementController::class, 'resetPassword']);
    });
    Route::middleware('can:board_types.manage')->group(function () {
        Route::post('/board-types', [BoardTypeController::class, 'store']);
        Route::put('/board-types/{boardType}', [BoardTypeController::class, 'update']);
        Route::delete('/board-types/{boardType}', [BoardTypeController::class, 'destroy']);
    });
});
