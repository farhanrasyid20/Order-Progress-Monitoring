<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('project_preparation_selections', function (Blueprint $table) {
            $id = $table->string('project_id', 128); if (Schema::getConnection()->getDriverName() === 'mysql') $id->collation('utf8mb4_bin');
            $table->string('kind', 12); $table->dateTime('selected_at', 3)->nullable();
            $table->primary(['project_id', 'kind']);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
        });
        Schema::create('process_history', function (Blueprint $table) {
            $table->id();
            $project = $table->string('project_id', 128); if (Schema::getConnection()->getDriverName() === 'mysql') $project->collation('utf8mb4_bin');
            $table->string('source', 12)->nullable(); $table->string('stage', 40)->nullable();
            $table->string('pic', 160)->nullable(); $table->date('deadline')->nullable();
            $table->string('process', 160); $table->string('status', 160);
            $table->dateTime('occurred_at', 3);
            $actor = $table->string('actor_user_id', 128)->nullable(); if (Schema::getConnection()->getDriverName() === 'mysql') $actor->collation('utf8mb4_bin');
            $table->string('actor_name', 160); $table->text('change_summary')->nullable(); $table->text('remark')->nullable();
            $table->index(['project_id', 'occurred_at', 'id']); $table->index(['process', 'occurred_at']); $table->index('actor_user_id');
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('actor_user_id')->references('id')->on('users')->restrictOnDelete();
        });
    }
    public function down(): void { Schema::dropIfExists('process_history'); Schema::dropIfExists('project_preparation_selections'); }
};
