<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('requirements', function (Blueprint $table) {
            $table->id();
            $project = $table->string('project_id', 128); if (Schema::getConnection()->getDriverName() === 'mysql') $project->collation('utf8mb4_bin');
            $table->string('kind', 12); $table->unsignedInteger('sequence'); $table->boolean('continued')->default(false);
            $table->string('requirement_type', 160)->default(''); $table->string('status', 24)->default('needed');
            $table->string('requested_by', 160)->default(''); $table->string('supplier', 160)->default('');
            $table->date('order_date')->nullable(); $table->date('expected_date')->nullable(); $table->date('arrival_date')->nullable();
            $table->string('invoice_number', 128)->default(''); $table->string('price_text', 80)->default('');
            $table->text('remark')->nullable(); $table->timestamps(3);
            $table->unique(['project_id','kind','sequence']); $table->index(['kind','status','updated_at']); $table->index(['project_id','kind','status']);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
        });
    }
    public function down(): void { Schema::dropIfExists('requirements'); }
};
