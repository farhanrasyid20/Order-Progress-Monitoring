<?php

namespace App\Http\Middleware;

use App\Support\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class EnsureCurrentSession {
    public function handle(Request $request, Closure $next) {
        $user = $request->user();
        if (! $user) return ApiResponse::error('unauthenticated', 'Unauthenticated.', 401);
        // Sanctum may also authenticate a stateless API request; only cookie sessions carry a session version.
        if (! $request->hasSession()) return $next($request);
        $version = $request->session()->get('auth_version', 0);
        if ((int) $version !== (int) $user->session_version) {
            // A valid remember cookie can start a new session; reset clears that cookie's server token.
            if (Auth::guard('web')->viaRemember() && ! $request->session()->has('auth_version')) {
                $request->session()->put('auth_version', (int) $user->session_version);
            } else {
                Auth::guard('web')->logout();
                $request->session()->invalidate();
                return ApiResponse::error('session_revoked', 'Session has been revoked. Sign in again.', 401);
            }
        }
        return $next($request);
    }
}
