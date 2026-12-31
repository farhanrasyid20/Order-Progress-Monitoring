<?php
namespace App\Http\Controllers;

use App\Models\User;
use App\Support\ApiResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    private function output(User $user): array {
        return [...$user->toArray(),
            'lastActive' => $user->last_active_at?->diffForHumans() ?? 'Never',
            'mustChangePassword' => (bool) $user->must_change_password];
    }
    public function login(Request $request)
    {
        $data = $request->validate(['identity' => 'required|string|max:254', 'password' => 'required|string', 'remember' => 'boolean']);
        $key = 'login:'.sha1(strtolower($data['identity']).'|'.$request->ip());
        if (RateLimiter::tooManyAttempts($key, 5)) return ApiResponse::error('too_many_attempts', 'Try again later.', 429);
        $identity = mb_strtolower(trim($data['identity']));
        $user = User::whereRaw('LOWER(email) = ?', [$identity])->first();
        if (! $user) {
            $matches = User::whereRaw('LOWER(name) = ?', [$identity])->limit(2)->get();
            if ($matches->count() === 1) $user = $matches->first();
        }
        if (! $user || $user->status !== 'Active' || ! $user->password_hash || ! Auth::guard('web')->attempt(['email' => $user->email, 'password' => $data['password'], 'status' => 'Active'], $data['remember'] ?? false)) {
            RateLimiter::hit($key, 60);
            throw ValidationException::withMessages(['identity' => ['Invalid credentials or inactive account.']]);
        }
        RateLimiter::clear($key);
        $request->session()->regenerate();
        $request->session()->put('auth_version', (int) $user->session_version);
        $user->forceFill(['last_active_at' => now()])->save();
        return ApiResponse::success(['user' => $this->output($user->fresh())]);
    }
    public function current(Request $request) { return ApiResponse::success(['user' => $this->output($request->user())]); }
    public function changePassword(Request $request, \App\Services\AuditWriter $audit) {
        $data = $request->validate([
            'currentPassword' => 'required|string',
            'newPassword' => ['required', 'string', 'min:8', 'different:currentPassword', function ($attribute, $value, $fail) {
                if ($value === 'password123') $fail('Choose a password other than the initial password.');
            }],
            'confirmNewPassword' => 'required|same:newPassword',
        ]);
        $user = $request->user();
        if (! Hash::check($data['currentPassword'], $user->password_hash ?? '')) {
            throw ValidationException::withMessages(['currentPassword' => ['Current password is incorrect.']]);
        }
        DB::transaction(function () use ($user, $data, $audit) {
            $user->forceFill(['password_hash' => Hash::make($data['newPassword']), 'must_change_password' => false,
                'remember_token' => null, 'session_version' => $user->session_version + 1])->save();
            $audit->write($user, 'user', $user->id, 'password_changed');
        });
        $request->session()->put('auth_version', (int) $user->session_version);
        $request->session()->regenerate();
        return ApiResponse::success(['user' => $this->output($user->fresh())]);
    }
    public function logout(Request $request) {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        return ApiResponse::success(['ok' => true]);
    }
}
