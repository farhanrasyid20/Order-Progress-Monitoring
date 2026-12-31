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
        Schema::create('qc_revisions', function (Blueprint $table) {
            $table->id(); $this->identifier($table, 'project_id'); $this->identifier($table, 'revision_group_id');
            $table->string('target_stage', 40); $table->string('label', 160); $table->dateTime('occurred_at', 3);
            $this->identifier($table, 'actor_user_id', true); $table->string('actor_name', 160);
            $table->text('notes')->nullable(); $table->json('previous_data_json')->nullable(); $table->string('source', 20);
            $table->unique(['revision_group_id','target_stage']); $table->index(['project_id','occurred_at','id']);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('actor_user_id')->references('id')->on('users')->restrictOnDelete();
        });
        Schema::create('fa_reports', function (Blueprint $table) {
            $this->identifier($table, 'project_id'); $table->primary('project_id');
            $table->string('iib_part_code', 128)->default(''); $table->string('number_fa', 128)->default('');
            $table->date('submission_date')->nullable(); $table->string('submission_status', 16)->default('Submitted');
            $table->string('pic', 160)->default(''); $table->string('return_status', 16)->default('Pending');
            $table->date('return_date')->nullable(); $table->string('pic_customer', 160)->default('');
            $table->text('notes')->nullable(); $table->unsignedInteger('current_revision')->default(0);
            $table->dateTime('recorded_at', 3); $table->dateTime('updated_at', 3);
            $this->identifier($table, 'updated_by_user_id', true); $table->string('updated_by_name', 160);
            $table->index(['return_status','submission_date']); $table->index('number_fa');
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('updated_by_user_id')->references('id')->on('users')->restrictOnDelete();
        });
        Schema::create('fa_report_versions', function (Blueprint $table) {
            $table->id(); $this->identifier($table, 'project_id'); $table->unsignedInteger('revision_no');
            $table->json('snapshot_json'); $this->identifier($table, 'legacy_file_batch_id', true);
            $table->dateTime('saved_at', 3); $this->identifier($table, 'saved_by_user_id', true);
            $table->string('saved_by_name', 160); $table->unique(['project_id','revision_no']);
            $table->index('legacy_file_batch_id');
            $table->foreign('project_id')->references('project_id')->on('fa_reports')->restrictOnDelete();
            $table->foreign('saved_by_user_id')->references('id')->on('users')->restrictOnDelete();
        });
        Schema::create('fa_report_files', function (Blueprint $table) {
            $table->unsignedBigInteger('fa_report_version_id'); $this->identifier($table, 'file_asset_id');
            $this->identifier($table, 'legacy_attachment_id', true); $table->unsignedSmallInteger('position')->default(0);
            $table->primary(['fa_report_version_id','file_asset_id']);
            $table->unique(['fa_report_version_id','position']); $table->index('file_asset_id'); $table->index('legacy_attachment_id');
            $table->foreign('fa_report_version_id')->references('id')->on('fa_report_versions')->restrictOnDelete();
            $table->foreign('file_asset_id')->references('id')->on('file_assets')->restrictOnDelete();
        });
        Schema::create('sample_submissions', function (Blueprint $table) {
            $table->id(); $this->identifier($table, 'project_id'); $table->date('submitted_date');
            $table->dateTime('recorded_at', 3); $this->identifier($table, 'actor_user_id', true);
            $table->string('actor_name', 160)->nullable(); $table->index(['project_id','recorded_at']); $table->index('submitted_date');
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('actor_user_id')->references('id')->on('users')->restrictOnDelete();
        });
    }
    public function down(): void {
        foreach (['sample_submissions','fa_report_files','fa_report_versions','fa_reports','qc_revisions'] as $table) Schema::dropIfExists($table);
    }
};
