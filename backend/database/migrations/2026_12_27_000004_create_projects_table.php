<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('projects', function (Blueprint $table) {
            $id = $table->string('id', 128); if (Schema::getConnection()->getDriverName() === 'mysql') $id->collation('utf8mb4_bin'); $id->primary();
            $table->string('project_no', 128)->unique();
            $table->string('entry_type', 12)->default('new');
            $table->string('root_project_no', 128);
            $table->string('source_project_no', 128)->nullable();
            $source = $table->string('source_project_id', 128)->nullable(); if (Schema::getConnection()->getDriverName() === 'mysql') $source->collation('utf8mb4_bin');
            $table->unsignedInteger('version_number')->default(0);
            $table->string('requirement_branch', 12)->nullable();
            $table->string('material_request_source', 12)->nullable();
            $table->string('customer', 255)->default('');
            $table->string('product', 255)->default('');
            $table->text('description')->nullable();
            $table->string('material', 255)->default('');
            $table->string('priority', 12)->default('Medium');
            $table->string('pic', 160)->default('');
            $table->date('project_date')->nullable();
            $table->date('deadline')->nullable();
            $activeTooling = $table->string('active_offset_tooling_id', 128)->nullable(); if (Schema::getConnection()->getDriverName() === 'mysql') $activeTooling->collation('utf8mb4_bin');
            $table->unsignedBigInteger('active_sample_file_id')->nullable();
            $table->unsignedBigInteger('lock_version')->default(0);
            $table->timestamps(3);
            $table->index(['project_date', 'id']);
            $table->index(['root_project_no', 'version_number']);
            $table->index('customer');
            $table->foreign('source_project_id')->references('id')->on('projects')->restrictOnDelete();
        });
        Schema::table('audit_events', function (Blueprint $table) { $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete(); });
    }
    public function down(): void { Schema::table('audit_events', fn (Blueprint $table) => $table->dropForeign(['project_id'])); Schema::dropIfExists('projects'); }
};
