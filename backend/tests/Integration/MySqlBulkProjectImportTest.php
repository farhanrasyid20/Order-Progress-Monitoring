<?php

namespace Tests\Integration;

use App\Models\User;
use App\Services\ProjectService;
use App\Services\XlsxProjectImportService;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use ZipArchive;

class MySqlBulkProjectImportTest extends TestCase {
    private function workbook(int $projectRows = 1, array $patches = []): UploadedFile {
        $headers = array_values(app(XlsxProjectImportService::class)->fields());
        $values = array_fill_keys(array_keys(app(XlsxProjectImportService::class)->fields()), '');
        $values = array_replace($values, ['mcNo' => '00009', 'custName' => 'MySQL Customer', 'component' => 'Box']);
        $xml = '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
        $rows = [$headers];
        for ($i = 0; $i < $projectRows; $i++) {
            $item = array_values(array_replace($values, $patches[$i] ?? []));
            $item[0] = str_pad((string) (9 + $i), 5, '0', STR_PAD_LEFT);
            $rows[] = $item;
        }
        foreach ($rows as $index => $items) {
            $row = $index + 1; $xml .= '<row r="'.$row.'">';
            foreach ($items as $column => $value) {
                $name = ''; $number = $column + 1;
                while ($number) { $number--; $name = chr(65 + $number % 26).$name; $number = intdiv($number, 26); }
                $xml .= '<c r="'.$name.$row.'" t="inlineStr"><is><t>'.htmlspecialchars($value, ENT_XML1).'</t></is></c>';
            }
            $xml .= '</row>';
        }
        $path = tempnam(sys_get_temp_dir(), 'cots-mysql-xlsx-');
        $zip = new ZipArchive(); $zip->open($path, ZipArchive::OVERWRITE);
        $zip->addFromString('[Content_Types].xml', '<Types/>');
        $zip->addFromString('xl/workbook.xml', '<workbook/>');
        $zip->addFromString('xl/worksheets/sheet1.xml', $xml.'</sheetData></worksheet>');
        $zip->close();
        $file = UploadedFile::fake()->createWithContent('projects.xlsx', file_get_contents($path));
        unlink($path);
        return $file;
    }

    public function test_import_draft_and_activation_are_atomic_on_cots_testing(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        $this->assertSame('YES', DB::selectOne("SELECT IS_NULLABLE AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='project_workflows' AND COLUMN_NAME='preparation_type'")->nullable);
        DB::beginTransaction();
        try {
            $user = User::create(['id' => 'mysql-bulk-designer', 'name' => 'Designer', 'email' => 'mysql-bulk@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $this->actingAs($user, 'web');
            $file = $this->workbook();
            $before = DB::table('projects')->count();
            $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()->assertJsonPath('data.summary.valid', 1);
            $this->assertSame($before, DB::table('projects')->count());
            $created = $this->post('/api/v1/projects/import', ['file' => $file, 'confirmed' => '1', 'rows' => [2]])->assertCreated()->json('data.created.0');
            $id = $created['projectId'];
            $this->assertDatabaseHas('project_workflows', ['project_id' => $id, 'preparation_type' => null, 'current_status' => 'draft']);
            $this->assertDatabaseHas('project_main_data', ['project_id' => $id, 'mc_no' => '00009']);
            $this->assertSame(0, DB::table('project_preparation_selections')->where('project_id', $id)->count());
            $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_activate', 'lockVersion' => 0,
                'values' => ['preparationType' => '', 'convertingRoute' => '', 'mainData' => ['mcNo' => '00009', 'custName' => 'MySQL Customer', 'component' => 'Box']]])->assertStatus(422);
            $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_activate', 'lockVersion' => 0,
                'values' => ['preparationType' => 'converting', 'convertingRoute' => 'by_design', 'mainData' => ['mcNo' => '00009', 'custName' => 'MySQL Customer', 'component' => 'Box']]])->assertOk();
            $this->assertDatabaseHas('project_workflows', ['project_id' => $id, 'preparation_type' => 'converting', 'current_status' => 'new']);
            $this->assertSame(1, DB::table('audit_events')->where('project_id', $id)->where('action', 'draft_activate')->count());
        } finally { DB::rollBack(); }
    }

    public function test_three_routes_import_as_drafts_and_retry_is_idempotent_on_mysql(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        DB::beginTransaction();
        try {
            $user = User::create(['id' => 'mysql-bulk-three-routes', 'name' => 'Superadmin', 'email' => 'mysql-bulk-three@example.test', 'role' => 'Superadmin', 'status' => 'Active']);
            $this->actingAs($user, 'web');
            $file = $this->workbook(3, [
                ['custName' => 'Sharp', 'preparationType' => 'converting', 'convertingRoute' => 'by_design'],
                ['custName' => 'Panasonic', 'preparationType' => 'converting', 'convertingRoute' => 'by_production'],
                ['custName' => 'Epson', 'preparationType' => 'offset'],
            ]);
            $before = DB::table('projects')->count();
            $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()->assertJsonPath('data.summary.valid', 3);
            $this->assertSame($before, DB::table('projects')->count());
            $created = $this->post('/api/v1/projects/import', ['file' => $file, 'confirmed' => '1', 'rows' => ['2', '3', '4']])
                ->assertCreated()->assertJsonPath('data.count', 3)->json('data.created');
            $ids = array_column($created, 'projectId');
            $this->assertSame(3, DB::table('project_workflows')->whereIn('project_id', $ids)->where('current_status', 'draft')->count());
            $this->assertSame(3, DB::table('project_main_data')->whereIn('project_id', $ids)->whereIn('mc_no', ['00009', '00010', '00011'])->count());
            $this->post('/api/v1/projects/import', ['file' => $file, 'confirmed' => '1', 'rows' => ['2', '3', '4']])
                ->assertCreated()->assertJsonPath('data.count', 0);
            $this->assertSame($before + 3, DB::table('projects')->count());
        } finally { DB::rollBack(); }
    }

    public function test_mysql_partial_failure_rolls_back_projects_and_audit(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        DB::beginTransaction();
        try {
            $user = User::create(['id' => 'mysql-bulk-rollback', 'name' => 'Designer', 'email' => 'mysql-bulk-rollback@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $this->actingAs($user, 'web');
            $this->app->instance(ProjectService::class, new class extends ProjectService {
                private int $calls = 0;
                public function createImportedDraft(array $input, User $actor): \App\Models\Project {
                    if (++$this->calls === 2) throw new \RuntimeException('Injected database failure');
                    return parent::createImportedDraft($input, $actor);
                }
            });
            $before = DB::table('projects')->count();
            $this->post('/api/v1/projects/import', ['file' => $this->workbook(2), 'confirmed' => '1', 'rows' => [2,3]])->assertStatus(500);
            $this->assertSame($before, DB::table('projects')->count());
            $this->assertSame(0, DB::table('audit_events')->where('actor_user_id', $user->id)->count());
        } finally { DB::rollBack(); }
    }
}
