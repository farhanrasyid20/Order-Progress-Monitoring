<?php
namespace App\Http\Controllers;
use App\Models\User;
use App\Services\AuditWriter;
use App\Support\ApiResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class UserManagementController extends Controller {
    private function output(User $user): array {
        return ['id' => $user->id, 'name' => $user->name, 'email' => $user->email, 'role' => $user->role,
            'status' => $user->status, 'lastActive' => $user->last_active_at?->diffForHumans() ?? 'Never'];
    }
    public function index() { return ApiResponse::success(['users' => User::orderBy('created_at', 'desc')->get()->map(fn ($u) => $this->output($u))->all()]); }
    public function store(Request $request, AuditWriter $audit) {
        $request->merge(['name' => trim((string) $request->input('name')), 'email' => mb_strtolower(trim((string) $request->input('email')))]);
        $data = $request->validate(['name' => 'required|string|max:160', 'email' => 'required|email|max:254|unique:users,email',
            'role' => ['required', Rule::in(['Superadmin', 'Designer', 'QC', 'Intern'])], 'status' => ['required', Rule::in(['Active', 'Inactive'])]]);
        $user = DB::transaction(function () use ($request, $data, $audit) {
            $user = User::create([...$data, 'id' => (string) Str::uuid(), 'email' => mb_strtolower($data['email']),
                'password_hash' => Hash::make('password123'), 'must_change_password' => true]);
            $audit->write($request->user(), 'user', $user->id, 'created', ['role' => $user->role, 'status' => $user->status]);
            return $user;
        });
        return ApiResponse::success(['user' => $this->output($user)], 201);
    }
    public function update(Request $request, User $user, AuditWriter $audit) {
        $request->merge(['name' => trim((string) $request->input('name')), 'email' => mb_strtolower(trim((string) $request->input('email')))]);
        $data = $request->validate(['name' => 'required|string|max:160', 'email' => ['required', 'email', 'max:254', Rule::unique('users', 'email')->ignore($user->id)],
            'role' => ['required', Rule::in(['Superadmin', 'Designer', 'QC', 'Intern'])], 'status' => ['required', Rule::in(['Active', 'Inactive'])]]);
        if ($user->id === $request->user()->id && ($data['role'] !== 'Superadmin' || $data['status'] !== 'Active')) return ApiResponse::error('self_deactivation', 'Cannot remove your own access.', 422);
        if ($user->role === 'Superadmin' && $user->status === 'Active' && ($data['role'] !== 'Superadmin' || $data['status'] !== 'Active') && User::where('role', 'Superadmin')->where('status', 'Active')->count() <= 1) return ApiResponse::error('last_superadmin', 'The last active Superadmin must remain.', 422);
        DB::transaction(function () use ($request, $data, $user, $audit) {
            $before = ['role' => $user->role, 'status' => $user->status];
            $user->update([...$data, 'email' => mb_strtolower($data['email'])]);
            if ($user->status === 'Inactive') $user->forceFill(['remember_token' => null])->save();
            $audit->write($request->user(), 'user', $user->id, 'updated', ['before' => $before, 'after' => ['role' => $user->role, 'status' => $user->status]]);
        });
        return ApiResponse::success(['user' => $this->output($user)]);
    }
    public function destroy(Request $request, User $user, AuditWriter $audit) {
        if ($user->id === $request->user()->id) return ApiResponse::error('self_deactivation', 'Cannot remove your own access.', 422);
        if ($user->role === 'Superadmin' && $user->status === 'Active' && User::where('role', 'Superadmin')->where('status', 'Active')->count() <= 1) return ApiResponse::error('last_superadmin', 'The last active Superadmin must remain.', 422);
        DB::transaction(function () use ($request, $user, $audit) {
            $user->forceFill(['status' => 'Inactive', 'remember_token' => null])->save();
            $audit->write($request->user(), 'user', $user->id, 'deactivated');
        });
        return ApiResponse::success(['user' => $this->output($user)]);
    }
    public function resetPassword(Request $request, User $user, AuditWriter $audit) {
        $data = $request->validate(['newPassword' => 'required|string|min:8', 'confirmNewPassword' => 'required|same:newPassword']);
        DB::transaction(function () use ($request, $user, $data, $audit) {
            $user->forceFill(['password_hash' => Hash::make($data['newPassword']), 'must_change_password' => true,
                'remember_token' => null, 'session_version' => $user->session_version + 1])->save();
            $audit->write($request->user(), 'user', $user->id, 'password_reset');
        });
        if ($user->id === $request->user()->id) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }
        return ApiResponse::success(['user' => $this->output($user->fresh())]);
    }
}
