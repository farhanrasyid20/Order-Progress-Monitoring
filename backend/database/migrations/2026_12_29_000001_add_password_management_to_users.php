<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration {
    public function up(): void {
        if (! Schema::hasColumn('users', 'must_change_password')) {
            Schema::table('users', fn (Blueprint $table) => $table->boolean('must_change_password')->default(false));
        }
        if (! Schema::hasColumn('users', 'session_version')) {
            Schema::table('users', fn (Blueprint $table) => $table->unsignedInteger('session_version')->default(0));
        }

        // Existing valid hashes remain untouched, including the bootstrap Superadmin.
        DB::table('users')->select('id', 'password_hash')->orderBy('id')->chunk(100, function ($users) {
            foreach ($users as $user) {
                $algorithm = $user->password_hash ? password_get_info($user->password_hash)['algoName'] : 'unknown';
                if (in_array($algorithm, ['bcrypt', 'argon2i', 'argon2id'], true)) continue;
                DB::transaction(function () use ($user) {
                    $query = DB::table('users')->where('id', $user->id);
                    $user->password_hash === null ? $query->whereNull('password_hash') : $query->where('password_hash', $user->password_hash);
                    if (! $query->update(['password_hash' => Hash::make('password123'), 'must_change_password' => true])) return;
                    DB::table('audit_events')->insert([
                        'entity_type' => 'user', 'entity_id' => $user->id, 'action' => 'password_initialized',
                        'actor_name' => 'System migration', 'occurred_at' => now(),
                        'request_correlation_id' => (string) Str::uuid(), 'detail_json' => json_encode(['reason' => 'missing_or_invalid_hash']),
                    ]);
                });
            }
        });
    }

    public function down(): void {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['must_change_password', 'session_version']);
        });
    }
};
