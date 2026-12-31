<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
    public function up(): void {
        Schema::create('project_main_data', function (Blueprint $table) {
            $id = $table->string('project_id', 128); if (Schema::getConnection()->getDriverName() === 'mysql') $id->collation('utf8mb4_bin'); $id->primary();
            foreach (['mc_no','component','cust_name','part_no','part_no2','set_value','sub','sing_doub','width','length','die_cut_sht','board_qua','cor_flut','crease_l','crease_w','slotting','i_size_l','i_size_w','i_size_h','printing','colours','disp_flag','unit','manf_join1','manf_join2','weight','assembly','colour2','colour3','colour4','colour5','finishing','fg_weight'] as $field) $table->string($field, 255)->default('');
            foreach (['liner1','fluting1','liner2','middle_liner','fluting2','liner3','paperboard_type','paperboard_gsm','fg_quantity','imposition','grammage','printing_side','printing_machine','varnish','lamination','coating_side','special_effect','pantone_count','special_colour_count','emboss','deboss','hotprint','spot_uv'] as $field) $table->string($field, 255)->nullable();
            $table->text('remark')->nullable();
            $table->index('mc_no'); $table->index('part_no'); $table->index('cust_name');
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
        });
    }
    public function down(): void { Schema::dropIfExists('project_main_data'); }
};
