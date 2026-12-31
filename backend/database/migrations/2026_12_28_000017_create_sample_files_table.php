<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    private function identifier(Blueprint $table, string $name, bool $nullable = false): void {
        $column = $table->string($name, 128);
        if ($nullable) $column->nullable();
        if (Schema::getConnection()->getDriverName() === 'mysql') $column->collation('utf8mb4_bin');
    }
    public function up(): void {
        Schema::create('sample_files', function (Blueprint $table) {
            $table->id(); $this->identifier($table, 'project_id'); $this->identifier($table, 'file_asset_id');
            $table->dateTime('uploaded_at', 3); $this->identifier($table, 'uploaded_by_user_id', true);
            $table->string('uploaded_by_name', 160); $table->unsignedBigInteger('process_history_id')->nullable();
            $table->unique(['project_id','file_asset_id']); $table->index(['project_id','uploaded_at']);
            $table->index('process_history_id');
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('file_asset_id')->references('id')->on('file_assets')->restrictOnDelete();
            $table->foreign('uploaded_by_user_id')->references('id')->on('users')->restrictOnDelete();
            $table->foreign('process_history_id')->references('id')->on('process_history')->restrictOnDelete();
        });
        Schema::table('projects', function (Blueprint $table) {
            $table->foreign('active_sample_file_id')->references('id')->on('sample_files')->restrictOnDelete();
        });
    }
    public function down(): void {
        Schema::table('projects', fn (Blueprint $table) => $table->dropForeign(['active_sample_file_id']));
        Schema::dropIfExists('sample_files');
    }
};
