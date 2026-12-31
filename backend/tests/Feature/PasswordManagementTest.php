<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

class PasswordManagementTest extends TestCase {
    use RefreshDatabase;

    private function account(string $id, string $role, string $password = 'existing-secret'): User {
        return User::create(['id' => $id, 'name' => $id, 'email' => "$id@example.test", 'role' => $role,
            'status' => 'Active', 'password_hash' => Hash::make($password)]);
    }

    public function test_initial_password_requires_change_and_never_leaks(): void {
        $this->withHeader('Origin', 'http://localhost:3000');
        $admin = $this->account('admin', 'Superadmin');
        $this->actingAs($admin, 'web');
        foreach (['Superadmin', 'Designer', 'QC', 'Intern'] as $role) {
            $id = $this->postJson('/api/v1/users', ['name' => $role, 'email' => strtolower($role).'@example.test',
                'role' => $role, 'status' => 'Active'])->assertCreated()->json('data.user.id');
            $user = User::findOrFail($id);
            $this->assertTrue(Hash::check('password123', $user->password_hash));
            $this->assertTrue($user->must_change_password);
            $this->assertFalse(str_contains($this->getJson('/api/v1/users')->getContent(), 'password123'));
        }
    }

    public function test_default_login_requires_change_before_business_access(): void {
        $this->withHeader('Origin', 'http://localhost:3000');
        User::create(['id' => 'designer', 'name' => 'Designer', 'email' => 'designer@example.test', 'role' => 'Designer',
            'status' => 'Active', 'password_hash' => Hash::make('password123'), 'must_change_password' => true]);
        $this->postJson('/api/v1/auth/login', ['identity' => 'designer@example.test', 'password' => 'password123'])->assertOk()
            ->assertJsonPath('data.user.mustChangePassword', true)->assertJsonMissingPath('data.user.password_hash')
            ->assertJsonMissingPath('data.user.session_version');
        $this->getJson('/api/v1/auth/me')->assertOk();
        $this->getJson('/api/v1/board-types')->assertForbidden()->assertJsonPath('error.code', 'password_change_required');
        $this->postJson('/api/v1/auth/change-password', ['currentPassword' => 'wrong', 'newPassword' => 'new-secret-123',
            'confirmNewPassword' => 'new-secret-123'])->assertUnprocessable();
        $this->postJson('/api/v1/auth/change-password', ['currentPassword' => 'password123', 'newPassword' => 'password123',
            'confirmNewPassword' => 'password123'])->assertUnprocessable();
        $this->postJson('/api/v1/auth/change-password', ['currentPassword' => 'password123', 'newPassword' => 'new-secret-123',
            'confirmNewPassword' => 'different'])->assertUnprocessable();
        $this->postJson('/api/v1/auth/change-password', ['currentPassword' => 'password123', 'newPassword' => 'new-secret-123',
            'confirmNewPassword' => 'new-secret-123'])->assertOk()->assertJsonPath('data.user.mustChangePassword', false);
        $this->getJson('/api/v1/board-types')->assertOk();
        $this->assertDatabaseHas('audit_events', ['entity_type' => 'user', 'action' => 'password_changed']);
        $this->assertFalse(str_contains(DB::table('audit_events')->where('action', 'password_changed')->first()->detail_json ?? '', 'new-secret-123'));
    }

    public function test_only_superadmin_can_reset_and_old_sessions_are_revoked(): void {
        $this->withHeader('Origin', 'http://localhost:3000');
        $admin = $this->account('admin', 'Superadmin');
        $target = $this->account('target', 'QC');
        $target->forceFill(['remember_token' => 'old-remember-token'])->save();
        $this->actingAs($admin, 'web');
        $this->postJson('/api/v1/users/target/reset-password', ['newPassword' => 'new-reset-123',
            'confirmNewPassword' => 'new-reset-123'])->assertOk();
        $target->refresh();
        $this->assertTrue(Hash::check('new-reset-123', $target->password_hash));
        $this->assertTrue($target->must_change_password);
        $this->assertNull($target->remember_token);
        $this->assertSame(1, $target->session_version);
        $this->assertDatabaseHas('audit_events', ['entity_id' => $target->id, 'action' => 'password_reset', 'actor_user_id' => $admin->id]);
        $this->assertFalse(str_contains(DB::table('audit_events')->where('action', 'password_reset')->first()->detail_json ?? '', 'new-reset-123'));
    }

    public function test_non_admin_cannot_reset(): void {
        $this->withHeader('Origin', 'http://localhost:3000');
        $this->account('admin', 'Superadmin');
        $this->actingAs($this->account('target', 'QC'), 'web');
        $this->postJson('/api/v1/users/admin/reset-password', ['newPassword' => 'new-reset-123',
            'confirmNewPassword' => 'new-reset-123'])->assertForbidden();
    }

    public function test_reset_password_is_usable_for_login_but_still_requires_change(): void {
        $this->withHeader('Origin', 'http://localhost:3000');
        $admin = $this->account('admin', 'Superadmin');
        $target = $this->account('target', 'QC');
        $this->actingAs($admin, 'web');
        $this->postJson('/api/v1/users/target/reset-password', ['newPassword' => 'reset-secret-123',
            'confirmNewPassword' => 'reset-secret-123'])->assertOk();
        $this->postJson('/api/v1/auth/logout')->assertOk();
        Auth::forgetGuards();
        $this->postJson('/api/v1/auth/login', ['identity' => $target->email, 'password' => 'existing-secret'])->assertUnprocessable();
        $this->postJson('/api/v1/auth/login', ['identity' => $target->email, 'password' => 'reset-secret-123'])->assertOk()
            ->assertJsonPath('data.user.mustChangePassword', true);
        $this->getJson('/api/v1/board-types')->assertForbidden()->assertJsonPath('error.code', 'password_change_required');
    }

    public function test_stale_session_is_rejected_after_reset(): void {
        $this->withHeader('Origin', 'http://localhost:3000');
        $target = $this->account('target', 'QC');
        $target->forceFill(['session_version' => 1, 'must_change_password' => true])->save();
        $this->actingAs($target, 'web')->withSession(['auth_version' => 0]);
        $this->getJson('/api/v1/auth/me')->assertUnauthorized()->assertJsonPath('error.code', 'session_revoked');
    }

    public function test_superadmin_reset_of_own_account_ends_current_session(): void {
        $this->withHeader('Origin', 'http://localhost:3000');
        $admin = $this->account('admin', 'Superadmin');
        $this->actingAs($admin, 'web');
        $this->postJson('/api/v1/users/admin/reset-password', ['newPassword' => 'self-reset-123',
            'confirmNewPassword' => 'self-reset-123'])->assertOk();
        $this->assertGuest('web');
        $this->assertTrue(User::findOrFail('admin')->must_change_password);
    }
}
