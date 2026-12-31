<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('users', function (Blueprint $table) {
            $id = $table->string('id', 128);
            if (Schema::getConnection()->getDriverName() === 'mysql') $id->collation('utf8mb4_bin');
            $id->primary();
            $table->string('name', 160);
            $table->string('email', 254)->unique();
            $table->string('role', 20);
            $table->string('status', 12)->default('Active');
            $table->string('password_hash')->nullable();
            $table->rememberToken();
            $table->dateTime('last_active_at', 3)->nullable();
            $table->timestamps(3);
            $table->index(['role', 'status']);
        });
    }
    public function down(): void { Schema::dropIfExists('users'); }
};
