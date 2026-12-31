<?php
namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class MasterDataTest extends TestCase {
    use RefreshDatabase;
    private function user(string $role, string $id): User {
        return User::create(['id' => $id, 'name' => $role, 'email' => "$id@example.test", 'role' => $role, 'status' => 'Active']);
    }
    public function test_superadmin_can_manage_users_and_board_types_with_audit(): void {
        $admin = $this->user('Superadmin', 'admin');
        $this->actingAs($admin, 'web');
        $created = $this->postJson('/api/v1/users', ['name' => 'Worker', 'email' => 'worker@example.test', 'role' => 'QC', 'status' => 'Active'])->assertCreated()->json('data.user.id');
        $this->assertNotEmpty($created);
        $this->assertTrue(Hash::check('password123', User::findOrFail($created)->password_hash));
        $this->assertTrue(User::findOrFail($created)->must_change_password);
        $this->putJson("/api/v1/users/$created", ['name' => 'Worker', 'email' => 'worker@example.test', 'role' => 'Designer', 'status' => 'Active'])->assertOk();
        $this->deleteJson("/api/v1/users/$created")->assertOk()->assertJsonPath('data.user.status', 'Inactive');
        $this->assertDatabaseHas('users', ['id' => $created, 'status' => 'Inactive']);
        $board = $this->postJson('/api/v1/board-types', ['name' => 'Single B', 'category' => 'Single Wall', 'fluteType' => 'b'])->assertCreated()->json('data.boardType.id');
        $this->putJson("/api/v1/board-types/$board", ['name' => 'Single C', 'category' => 'Single Wall', 'fluteType' => 'c'])->assertOk();
        $this->deleteJson("/api/v1/board-types/$board")->assertOk()->assertJsonPath('data.boardType.status', 'Inactive');
        $this->assertSame(6, DB::table('audit_events')->count());
        $this->deleteJson('/api/v1/users/admin')->assertUnprocessable();
    }
    public function test_other_roles_cannot_mutate_master_data(): void {
        foreach (['Designer', 'QC', 'Intern'] as $role) {
            $this->actingAs($this->user($role, strtolower($role)), 'web');
            $this->getJson('/api/v1/users')->assertForbidden();
            $this->postJson('/api/v1/users', ['name' => 'Bad'])->assertForbidden();
            $this->postJson('/api/v1/board-types', ['name' => 'Bad'])->assertForbidden();
            $this->getJson('/api/v1/board-types')->assertOk();
        }
    }
}
