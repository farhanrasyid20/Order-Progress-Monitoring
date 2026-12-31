<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::create('file_assets', function (Blueprint $table) {
            $id = $table->string('id', 128);
            $uploader = $table->string('uploaded_by_user_id', 128)->nullable();
            if (Schema::getConnection()->getDriverName() === 'mysql') {
                $id->collation('utf8mb4_bin');
                $uploader->collation('utf8mb4_bin');
            }
            $table->primary('id');
            $table->string('storage_disk', 64)->default('private');
            $table->string('storage_key', 512);
            $table->string('original_name', 255);
            $table->unsignedBigInteger('size_bytes');
            $table->string('mime_type', 160);
            $table->char('sha256', 64);
            $table->timestamp('uploaded_at', 3);
            $table->string('uploaded_by_name', 160);
            $table->string('source_kind', 20);
            $table->unique(['storage_disk', 'storage_key']);
            $table->index(['sha256', 'size_bytes']);
            $table->foreign('uploaded_by_user_id')->references('id')->on('users')->nullOnDelete();
        });
    }
    public function down(): void { Schema::dropIfExists('file_assets'); }
};
