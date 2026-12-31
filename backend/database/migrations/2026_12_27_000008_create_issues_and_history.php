<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('issues', function (Blueprint $table) {
            $table->id();
            $project = $table->string('project_id', 128)->nullable(); if (Schema::getConnection()->getDriverName() === 'mysql') $project->collation('utf8mb4_bin');
            $table->string('project_code', 128)->default(''); $table->string('source', 160)->default('');
            $table->string('part_code', 128)->default(''); $table->string('product_description', 255)->default('');
            $table->date('date_found'); $table->text('error_description'); $table->string('category', 100)->default('');
            $table->string('prepared_by', 160); $table->string('found_by', 160); $table->text('action_text');
            $table->date('target_date')->nullable(); $table->string('status', 12)->default('Open');
            $table->date('date_closed')->nullable(); $table->text('remark')->nullable(); $table->timestamps(3);
            $table->index(['project_id', 'status']); $table->index(['status', 'date_found']); $table->index('part_code'); $table->index('project_code');
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
        });
        Schema::create('issue_history', function (Blueprint $table) {
            $table->id(); $table->foreignId('issue_id')->constrained('issues')->restrictOnDelete();
            $table->dateTime('occurred_at', 3);
            $actor = $table->string('actor_user_id', 128)->nullable(); if (Schema::getConnection()->getDriverName() === 'mysql') $actor->collation('utf8mb4_bin');
            $table->string('actor_name', 160); $table->text('summary');
            $table->index(['issue_id', 'occurred_at', 'id']);
            $table->foreign('actor_user_id')->references('id')->on('users')->restrictOnDelete();
        });
    }
    public function down(): void { Schema::dropIfExists('issue_history'); Schema::dropIfExists('issues'); }
};
