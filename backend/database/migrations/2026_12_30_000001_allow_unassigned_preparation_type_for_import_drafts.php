<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::table('project_workflows', function (Blueprint $table) {
            $table->string('preparation_type', 16)->nullable()->change();
        });
    }

    public function down(): void {
        if (DB::table('project_workflows')->whereNull('preparation_type')->exists()) {
            throw new RuntimeException('Cannot restore NOT NULL while unassigned import drafts exist. Assign their preparation types first.');
        }
        Schema::table('project_workflows', function (Blueprint $table) {
            $table->string('preparation_type', 16)->nullable(false)->change();
        });
    }
};
