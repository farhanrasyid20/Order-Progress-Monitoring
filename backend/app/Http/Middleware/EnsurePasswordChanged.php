<?php

namespace App\Http\Middleware;

use App\Support\ApiResponse;
use Closure;
use Illuminate\Http\Request;

class EnsurePasswordChanged {
    public function handle(Request $request, Closure $next) {
        if ($request->user()?->must_change_password) {
            return ApiResponse::error('password_change_required', 'Change your password before continuing.', 403);
        }
        return $next($request);
    }
}
