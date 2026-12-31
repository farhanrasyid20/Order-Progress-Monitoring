<?php
namespace Tests\Integration;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class MySqlAuthenticationTest extends TestCase
{
    public function test_runtime_mysql_master_data_and_audit_transaction(): void
    {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        try {
            $admin = User::create(['id' => 'mysql-master-admin', 'name' => 'Probe Admin', 'email' => 'mysql-master-admin@example.test', 'role' => 'Superadmin', 'status' => 'Active']);
            $this->actingAs($admin, 'web');
            $board = $this->postJson('/api/v1/board-types', ['name' => 'Probe Single', 'category' => 'Single Wall', 'fluteType' => 'B'])->assertCreated()->json('data.boardType.id');
            $this->assertDatabaseHas('board_types', ['id' => $board, 'status' => 'Active']);
            $this->assertDatabaseHas('audit_events', ['entity_id' => $board, 'actor_user_id' => $admin->id]);
            $this->deleteJson("/api/v1/board-types/$board")->assertOk();
            $this->assertDatabaseHas('board_types', ['id' => $board, 'status' => 'Inactive']);
        } finally { DB::rollBack(); }
    }
    public function test_runtime_mysql_authentication_and_schema(): void
    {
        $this->assertSame('mysql', DB::getDriverName());
        $identity = DB::selectOne('SELECT CURRENT_USER() account, DATABASE() db, @@datadir datadir');
        $this->assertSame('cots_test@127.0.0.1', $identity->account);
        $this->assertSame('cots_testing', $identity->db);
        $this->assertStringContainsString('laragon', strtolower($identity->datadir));
        DB::beginTransaction();
        try {
            User::create(['id' => 'mysql-auth-probe', 'name' => 'Probe', 'email' => 'mysql-probe@example.test', 'role' => 'Superadmin', 'status' => 'Active', 'password_hash' => Hash::make('long-secret-value')]);
            $this->withHeader('Origin', 'http://localhost:3000')->postJson('/api/v1/auth/login', ['identity' => 'mysql-probe@example.test', 'password' => 'long-secret-value', 'remember' => false])->assertOk();
            $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.user.id', 'mysql-auth-probe');
            $this->postJson('/api/v1/auth/logout')->assertOk();
            $this->assertGuest('web');
        } finally { DB::rollBack(); }
    }
}
