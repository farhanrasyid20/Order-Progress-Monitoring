<?php
namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AuthenticationTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_session_current_user_and_logout(): void
    {
        User::create(['id' => 'admin-1', 'name' => 'Admin', 'email' => 'admin@example.test', 'role' => 'Superadmin', 'status' => 'Active', 'password_hash' => Hash::make('long-secret-value')]);
        $this->withHeader('Origin', 'http://localhost:3000')
            ->postJson('/api/v1/auth/login', ['identity' => 'ADMIN@example.test', 'password' => 'long-secret-value', 'remember' => true])
            ->assertOk()->assertJsonPath('data.user.id', 'admin-1');
        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.user.role', 'Superadmin');
        $this->postJson('/api/v1/auth/logout')->assertOk();
        $this->assertGuest('web');
    }

    public function test_inactive_and_unactivated_accounts_cannot_login(): void
    {
        User::create(['id' => 'inactive', 'name' => 'Inactive', 'email' => 'inactive@example.test', 'role' => 'QC', 'status' => 'Inactive', 'password_hash' => Hash::make('long-secret-value')]);
        User::create(['id' => 'unactivated', 'name' => 'Unactivated', 'email' => 'unactivated@example.test', 'role' => 'Intern', 'status' => 'Active']);
        foreach (['inactive@example.test', 'unactivated@example.test'] as $email) {
            $this->withHeader('Origin', 'http://localhost:3000')->postJson('/api/v1/auth/login', ['identity' => $email, 'password' => 'long-secret-value'])->assertUnprocessable();
        }
    }

    public function test_deactivation_blocks_existing_session(): void
    {
        $user = User::create(['id' => 'active-now', 'name' => 'Active', 'email' => 'active@example.test', 'role' => 'QC', 'status' => 'Active', 'password_hash' => Hash::make('long-secret-value')]);
        $this->actingAs($user, 'web');
        $user->update(['status' => 'Inactive']);
        $this->getJson('/api/v1/auth/me')->assertUnauthorized()->assertJsonPath('error.code', 'inactive_account');
    }
}
