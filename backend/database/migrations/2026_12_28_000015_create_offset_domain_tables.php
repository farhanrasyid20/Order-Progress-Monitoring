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
        Schema::create('offset_spks', function (Blueprint $table) {
            $this->identifier($table, 'id'); $table->primary('id'); $this->identifier($table, 'project_id');
            $table->string('customer', 255)->default(''); $table->string('product_name', 255)->default('');
            foreach (['fg_quantity','grammage','plano_size','up_value','waste','plano_sheets'] as $key) $table->string($key, 80)->default('');
            $table->string('paper_type', 160)->default('');
            foreach (['colors','machine','finishing'] as $key) $table->string($key, 160)->default('');
            $table->date('deadline')->nullable(); $table->text('remark')->nullable();
            $table->string('status', 24); $table->dateTime('created_at', 3);
            $table->index(['project_id','created_at']); $table->index(['status','deadline']);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
        });
        Schema::create('offset_prepress', function (Blueprint $table) {
            $this->identifier($table, 'project_id'); $table->primary('project_id');
            $table->string('no_jo_pn_code', 128)->default(''); $table->string('id_plate', 128)->default('');
            $table->string('plate_type', 20)->default(''); $table->string('fg_quantity', 80)->default('');
            foreach (['proof_color','plot','plate','ink'] as $key) $table->string($key, 12)->default('');
            $table->text('remark')->nullable(); $table->dateTime('recorded_at', 3);
            $this->identifier($table, 'updated_by_user_id', true); $table->string('updated_by_name', 160);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('updated_by_user_id')->references('id')->on('users')->nullOnDelete();
        });
        Schema::create('offset_preparation_plans', function (Blueprint $table) {
            $this->identifier($table, 'project_id'); $table->primary('project_id');
            $table->text('remark')->nullable(); $table->dateTime('updated_at', 3);
            $this->identifier($table, 'updated_by_user_id', true); $table->string('updated_by_name', 160);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('updated_by_user_id')->references('id')->on('users')->nullOnDelete();
        });
        Schema::create('offset_tooling_records', function (Blueprint $table) {
            $this->identifier($table, 'id'); $table->primary('id'); $this->identifier($table, 'project_id', true);
            $table->string('mc_no', 128)->default(''); $table->string('status', 24);
            $table->string('grammage', 80)->default(''); $table->string('priority', 12)->default(''); $table->string('machine', 80)->default('');
            foreach (['order_date','expected_date','received_date'] as $key) $table->date($key)->nullable();
            $table->string('supplier', 160)->default(''); $table->string('invoice_number', 128)->default('');
            $table->string('price_text', 80)->default(''); $table->text('remark')->nullable();
            $table->string('open_width', 80)->nullable(); $table->string('open_length', 80)->nullable();
            $table->string('customer', 255)->nullable(); $table->text('description')->nullable();
            $table->string('material', 255)->nullable(); $table->string('imposition', 80)->nullable();
            $table->string('pic', 160)->nullable(); $table->dateTime('recorded_at', 3);
            $this->identifier($table, 'updated_by_user_id', true); $table->string('updated_by_name', 160);
            $table->index(['project_id','recorded_at']); $table->index('mc_no'); $table->index('status');
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('updated_by_user_id')->references('id')->on('users')->nullOnDelete();
        });
        Schema::create('offset_preparation_branches', function (Blueprint $table) {
            $this->identifier($table, 'project_id'); $table->string('kind', 12);
            $table->string('state', 12)->default('draft'); $this->identifier($table, 'draft_tooling_id', true);
            $table->dateTime('updated_at', 3); $table->primary(['project_id','kind']); $table->index(['kind','state']);
            $table->foreign('project_id')->references('project_id')->on('offset_preparation_plans')->restrictOnDelete();
            $table->foreign('draft_tooling_id')->references('id')->on('offset_tooling_records')->restrictOnDelete();
        });
        Schema::create('offset_branch_submissions', function (Blueprint $table) {
            $this->identifier($table, 'id'); $table->primary('id'); $this->identifier($table, 'project_id');
            $table->string('kind', 12); $table->string('state', 12)->default('submitted');
            $table->dateTime('created_at', 3); $table->dateTime('updated_at', 3);
            $this->identifier($table, 'updated_by_user_id', true); $table->string('updated_by_name', 160);
            $table->index(['project_id','kind','created_at']);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('updated_by_user_id')->references('id')->on('users')->nullOnDelete();
        });
        Schema::create('offset_preparation_progress', function (Blueprint $table) {
            $this->identifier($table, 'project_id'); $table->string('step', 12); $table->primary(['project_id','step']);
            $table->unsignedInteger('revision')->default(0); $table->dateTime('completed_at', 3)->nullable();
            $this->identifier($table, 'completed_by_user_id', true); $table->string('completed_by_name', 160)->nullable();
            $table->char('fingerprint', 64)->nullable(); $table->index(['step','completed_at']);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('completed_by_user_id')->references('id')->on('users')->nullOnDelete();
        });
        Schema::create('offset_varnish', function (Blueprint $table) {
            $this->identifier($table, 'project_id'); $table->primary('project_id');
            $table->string('status', 24)->default(''); $table->text('remark')->nullable();
            $table->unsignedInteger('revision')->default(0); $table->dateTime('completed_at', 3)->nullable();
            $this->identifier($table, 'completed_by_user_id', true); $table->string('completed_by_name', 160)->nullable();
            $table->char('fingerprint', 64)->nullable(); $table->dateTime('updated_at', 3);
            $this->identifier($table, 'updated_by_user_id', true); $table->string('updated_by_name', 160);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('completed_by_user_id')->references('id')->on('users')->nullOnDelete();
            $table->foreign('updated_by_user_id')->references('id')->on('users')->nullOnDelete();
        });
        Schema::create('offset_printing', function (Blueprint $table) {
            $this->identifier($table, 'project_id'); $table->primary('project_id');
            foreach (['printing_status','glue_status','finishing_status','diecut_status'] as $key) $table->string($key, 12)->default('Waiting');
            $table->text('notes')->nullable(); $table->dateTime('recorded_at', 3);
            $this->identifier($table, 'updated_by_user_id', true); $table->string('updated_by_name', 160);
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('updated_by_user_id')->references('id')->on('users')->nullOnDelete();
        });
        Schema::table('projects', function (Blueprint $table) {
            $table->foreign('active_offset_tooling_id')->references('id')->on('offset_tooling_records')->restrictOnDelete();
        });
    }
    public function down(): void {
        Schema::table('projects', fn (Blueprint $table) => $table->dropForeign(['active_offset_tooling_id']));
        foreach (['offset_printing','offset_varnish','offset_preparation_progress','offset_branch_submissions','offset_preparation_branches',
            'offset_tooling_records','offset_preparation_plans','offset_prepress','offset_spks'] as $name) Schema::dropIfExists($name);
    }
};
