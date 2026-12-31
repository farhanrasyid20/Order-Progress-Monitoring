<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::table('project_workflows', function (Blueprint $table) {
            $asset = $table->string('drawing_asset_id', 128)->nullable()->after('drawing_file_name');
            if (Schema::getConnection()->getDriverName() === 'mysql') $asset->collation('utf8mb4_bin');
            $table->foreign('drawing_asset_id')->references('id')->on('file_assets')->nullOnDelete();
        });
    }
    public function down(): void {
        Schema::table('project_workflows', function (Blueprint $table) {
            $table->dropForeign(['drawing_asset_id']);
            $table->dropColumn('drawing_asset_id');
        });
    }
};
