<?php
namespace Tests\Integration;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;
use App\Models\User;
use App\Services\ProjectService;
use App\Services\DrawingAssetService;
use App\Services\AuditWriter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

class MySqlPhase5SchemaTest extends TestCase {
    public function test_project_creation_uses_runtime_dml_and_rolls_back_cleanly(): void {
        DB::beginTransaction();
        try {
            $actor = User::create(['id' => 'phase5-project-probe', 'name' => 'Probe', 'email' => 'phase5-probe@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'pic' => 'Probe', 'projectDate' => '2026-12-27', 'deadline' => '2027-01-02', 'drawingLink' => '', 'mainData' => ['custName' => 'Test', 'component' => 'Box']], $actor);
            $this->assertDatabaseHas('projects', ['id' => $project->id]);
            $this->assertDatabaseHas('project_workflows', ['project_id' => $project->id, 'stage' => 'order']);
            $this->assertDatabaseHas('process_history', ['project_id' => $project->id, 'actor_user_id' => $actor->id]);
        } finally { DB::rollBack(); }
    }
    public function test_phase_five_schema_uses_matching_string_ids_and_foreign_keys(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        foreach (['projects', 'project_main_data', 'project_workflows', 'project_preparation_selections', 'process_history', 'issues', 'issue_history', 'requirements', 'file_assets'] as $table) {
            $this->assertTrue(Schema::hasTable($table), $table);
        }
        $rows = DB::select("SELECT COLUMN_TYPE AS column_type, CHARACTER_SET_NAME AS character_set_name, COLLATION_NAME AS collation_name FROM information_schema.columns WHERE table_schema = DATABASE() AND ((table_name='projects' AND column_name='id') OR (table_name='process_history' AND column_name IN ('project_id','actor_user_id','drawing_asset_id')) OR (table_name='issues' AND column_name='project_id') OR (table_name='requirements' AND column_name='project_id') OR (table_name='file_assets' AND column_name IN ('id','uploaded_by_user_id')) OR (table_name='project_workflows' AND column_name='drawing_asset_id'))");
        $this->assertCount(9, $rows);
        foreach ($rows as $row) {
            $this->assertSame('varchar(128)', $row->column_type);
            $this->assertSame('utf8mb4', $row->character_set_name);
            $this->assertSame('utf8mb4_bin', $row->collation_name);
        }
    }
    public function test_runtime_can_attach_private_drawing_and_rollback_database_rows(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        Storage::fake('private');
        DB::beginTransaction();
        try {
            $actor = User::create(['id' => 'phase5-drawing-probe', 'name' => 'Probe', 'email' => 'drawing-probe@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $project = app(ProjectService::class)->create(['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting', 'convertingRoute' => 'by_design', 'pic' => 'Probe', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '', 'mainData' => []], $actor);
            $asset = app(DrawingAssetService::class)->store(UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.4 mysql test'), $actor);
            $updated = app(DrawingAssetService::class)->attach($project, $asset, $actor, app(AuditWriter::class));
            $this->assertSame($asset->id, $updated->workflow->drawing_asset_id);
            $this->assertDatabaseHas('file_assets', ['id' => $asset->id, 'source_kind' => 'drawing']);
            $this->assertDatabaseHas('process_history', ['project_id' => $project->id, 'drawing_asset_id' => $asset->id]);
        } finally { DB::rollBack(); }
    }
}
