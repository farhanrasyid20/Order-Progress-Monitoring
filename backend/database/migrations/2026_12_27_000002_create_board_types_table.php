<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('board_types', function (Blueprint $table) {
            $id = $table->string('id', 128);
            if (Schema::getConnection()->getDriverName() === 'mysql') $id->collation('utf8mb4_bin');
            $id->primary();
            $table->string('name', 160)->unique();
            $table->string('category', 40);
            $table->string('flute_type', 80)->default('');
            $table->string('status', 12)->default('Active');
            $table->timestamps(3);
            $table->index(['status', 'category']);
        });
    }
    public function down(): void { Schema::dropIfExists('board_types'); }
};
