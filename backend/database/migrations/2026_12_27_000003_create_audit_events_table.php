<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('audit_events', function (Blueprint $table) {
            $table->id();
            $projectId = $table->string('project_id', 128)->nullable();
            if (Schema::getConnection()->getDriverName() === 'mysql') $projectId->collation('utf8mb4_bin');
            $table->string('entity_type', 64);
            $table->string('entity_id', 128);
            $table->string('action', 80);
            $actorId = $table->string('actor_user_id', 128)->nullable();
            if (Schema::getConnection()->getDriverName() === 'mysql') $actorId->collation('utf8mb4_bin');
            $table->string('actor_name', 160);
            $table->dateTime('occurred_at', 3);
            $table->string('request_correlation_id', 128)->nullable();
            $table->string('idempotency_key', 128)->nullable()->unique();
            $table->char('request_fingerprint', 64)->nullable();
            $table->json('idempotency_result_json')->nullable();
            $table->unsignedBigInteger('expected_lock_version')->nullable();
            $table->unsignedBigInteger('result_lock_version')->nullable();
            $table->text('change_summary')->nullable();
            $table->json('detail_json')->nullable();
            $table->index('request_correlation_id');
            $table->index(['entity_type', 'entity_id', 'occurred_at']);
            $table->index(['project_id', 'occurred_at']);
            $table->index(['actor_user_id', 'occurred_at']);
            $table->foreign('actor_user_id')->references('id')->on('users')->restrictOnDelete();
        });
    }
    public function down(): void { Schema::dropIfExists('audit_events'); }
};
