<?php

namespace Tests\Integration;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class MySqlPasswordManagementTest extends TestCase {
    public function test_runtime_password_management_on_testing_schema_only(): void {
        $identity = DB::selectOne('SELECT CURRENT_USER() account, DATABASE() db, @@datadir datadir');
        $this->assertSame('cots_test@127.0.0.1', $identity->account);
        $this->assertSame('cots_testing', $identity->db);
        $this->assertStringContainsString('laragon', strtolower($identity->datadir));
        $this->assertTrue(DB::getSchemaBuilder()->hasColumns('users', ['must_change_password', 'session_version']));
        DB::beginTransaction();
        try {
            $admin = User::create(['id' => 'mysql-password-admin', 'name' => 'Probe Admin', 'email' => 'mysql-password-admin@example.test',
                'role' => 'Superadmin', 'status' => 'Active', 'password_hash' => Hash::make('admin-secret-123')]);
            $this->actingAs($admin, 'web');
            $created = $this->postJson('/api/v1/users', ['name' => 'Probe User', 'email' => 'mysql-password-user@example.test',
                'role' => 'QC', 'status' => 'Active'])->assertCreated()->json('data.user.id');
            $this->assertTrue(Hash::check('password123', User::findOrFail($created)->password_hash));
            $this->postJson("/api/v1/users/$created/reset-password", ['newPassword' => 'reset-secret-123',
                'confirmNewPassword' => 'reset-secret-123'])->assertOk();
            $user = User::findOrFail($created);
            $this->assertTrue(Hash::check('reset-secret-123', $user->password_hash));
            $this->assertTrue($user->must_change_password);
            $this->assertSame(1, $user->session_version);
            $this->assertDatabaseHas('audit_events', ['entity_id' => $created, 'action' => 'password_reset']);
        } finally { DB::rollBack(); }
    }
}
