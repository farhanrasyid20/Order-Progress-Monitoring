<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::create('sample_progress', function (Blueprint $table) {
            $table->id();
            $project = $table->string('project_id', 128);
            if (Schema::getConnection()->getDriverName() === 'mysql') $project->collation('utf8mb4_bin');
            $table->unsignedInteger('sequence');
            $table->string('pic', 160)->default('');
            $table->date('deadline')->nullable();
            $table->string('sample_number', 128)->default('');
            $table->text('notes')->nullable();
            $table->dateTime('recorded_at', 3);
            $table->unique(['project_id','sequence']);
            $table->index('sample_number');
            $table->index(['project_id','recorded_at']);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
        });
    }
    public function down(): void { Schema::dropIfExists('sample_progress'); }
};
