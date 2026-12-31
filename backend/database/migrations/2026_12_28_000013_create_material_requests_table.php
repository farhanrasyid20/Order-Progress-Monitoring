<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::create('material_requests', function (Blueprint $table) {
            $table->id();
            $project = $table->string('project_id', 128);
            if (Schema::getConnection()->getDriverName() === 'mysql') $project->collation('utf8mb4_bin');
            $table->unsignedInteger('sequence');
            $table->string('source', 12)->nullable();
            $table->string('offset_next_step', 20)->nullable();
            $table->string('mi_number', 128)->default('');
            $table->string('status', 20)->default('draft');
            $table->string('requested_by', 160)->default('');
            $table->date('request_date')->nullable();
            $table->string('material', 255)->default('');
            $table->string('quantity_text', 80)->default('');
            $table->string('unit', 40)->default('');
            $table->text('remark')->nullable();
            $table->timestamps(3);
            $table->unique(['project_id','sequence']);
            $table->index(['status','request_date']);
            $table->index(['project_id','source']);
            $table->index('mi_number');
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
        });
    }
    public function down(): void { Schema::dropIfExists('material_requests'); }
};
