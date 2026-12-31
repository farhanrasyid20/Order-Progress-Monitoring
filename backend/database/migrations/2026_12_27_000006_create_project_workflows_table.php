<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('project_workflows', function (Blueprint $table) {
            $id = $table->string('project_id', 128); if (Schema::getConnection()->getDriverName() === 'mysql') $id->collation('utf8mb4_bin'); $id->primary();
            $table->string('preparation_type', 16);
            $table->string('converting_route', 20)->nullable();
            $table->string('production_order', 24)->nullable();
            $table->boolean('material_requested')->default(false);
            $table->string('drawing_status', 32)->nullable();
            foreach (['tooling_ready','rubber_ready','tooling_forwarded','rubber_forwarded','material_ready','material_forwarded_tooling','material_forwarded_rubber'] as $field) $table->boolean($field)->nullable();
            $table->text('offset_handoff_remark')->nullable();
            $table->string('stage', 40)->default('order');
            $table->string('current_stage', 20)->default('order');
            $table->string('current_process', 160)->default('');
            $table->string('current_status', 20)->default('new');
            $table->unsignedTinyInteger('progress')->default(0);
            $table->string('display_process', 160)->default('');
            $table->string('display_status', 160)->default('');
            $table->string('display_tone', 12)->default('neutral');
            $table->unsignedTinyInteger('display_progress')->default(0);
            $table->string('qc_revision_target', 40)->nullable();
            $table->json('qc_revision_targets')->nullable();
            $table->text('drawing_link')->nullable();
            $table->text('drawing_network_path')->nullable();
            $table->string('drawing_file_name', 255)->nullable();
            $table->string('design_decision', 12)->nullable();
            $table->boolean('fa_completed')->default(false);
            $table->boolean('sample_submitted')->default(false);
            $table->boolean('fa_update_only')->default(false);
            $table->dateTime('updated_at', 3);
            $table->index(['current_status', 'current_stage']);
            $table->index(['stage', 'updated_at']);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
        });
    }
    public function down(): void { Schema::dropIfExists('project_workflows'); }
};
