<?php
namespace App\Http\Middleware;

use App\Support\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class EnsureActiveUser {
    public function handle(Request $request, Closure $next) {
        if ($request->user()?->status !== 'Active') {
            Auth::guard('web')->logout();
            if ($request->hasSession()) $request->session()->invalidate();
            return ApiResponse::error('inactive_account', 'Account is inactive.', 401);
        }
        return $next($request);
    }
}
