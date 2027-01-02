<?php

namespace Tests\Integration;

use App\Models\User;
use App\Services\ProjectService;
use App\Services\NewProjectIdentity;
use App\Services\XlsxProjectImportService;
use Carbon\Carbon;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use ZipArchive;

class MySqlBulkProjectImportTest extends TestCase {
    public function test_mysql_creation_lock_blocks_a_second_connection_until_release(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        config(['database.connections.cots_sample_probe' => config('database.connections.'.DB::getDefaultConnection())]);
        try {
            app(NewProjectIdentity::class)->runLocked(function () {
                $other = DB::connection('cots_sample_probe');
                $this->assertSame(0, (int) $other->selectOne("SELECT GET_LOCK('cots:new-project-identity', 0) acquired")->acquired);
            });
            $this->assertSame(1, (int) DB::connection('cots_sample_probe')
                ->selectOne("SELECT GET_LOCK('cots:new-project-identity', 0) acquired")->acquired);
            DB::connection('cots_sample_probe')->selectOne("SELECT RELEASE_LOCK('cots:new-project-identity') released");
        } finally { DB::purge('cots_sample_probe'); }
    }
    public function test_mysql_version_up_reference_lineage_and_idempotent_production_plan(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        try {
            $user = User::create(['id' => 'mysql-version-designer', 'name' => 'Designer',
                'email' => 'mysql-version@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $this->actingAs($user, 'web');
            $input = ['entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_production',
                'mainData' => ['custName' => 'MySQL Version', 'partNo' => 'MYSQL-VERSION', 'component' => 'Box']];
            $source = $this->postJson('/api/v1/projects', $input)->assertCreated()->json('data.project');
            $values = [...$input, 'entryType' => 'version_up', 'previousProjectCode' => $source['no'],
                'requestKey' => '597dff6d-689b-40d0-a36a-c3f55f3d96b5'];
            $first = $this->postJson('/api/v1/projects', $values)->assertCreated()->json('data.project');
            $second = $this->postJson('/api/v1/projects', $values)->assertCreated()->json('data.project');
            $this->assertSame($first['id'], $second['id']);
            $this->assertMatchesRegularExpression('/^S[0-9]{6}$/', $source['no']);
            $this->assertSame((int) substr($source['no'], -4) + 1, (int) substr($first['no'], -4));
            $this->assertSame($source['id'], $first['sourceProjectId']);
            $this->assertSame($source['no'], $first['lineage']['rootProjectNo']);
            $this->assertSame('Version Up', $first['status']);
            $this->assertSame(['tooling', 'rubber'], $first['workflow']['preparationOrders']);
            $this->assertTrue($first['workflow']['materialRequested']);
            $this->assertSame(2, DB::table('requirements')->where('project_id', $first['id'])->count());
            $this->assertSame(2, DB::table('project_preparation_selections')->where('project_id', $first['id'])->count());
            $this->assertSame(1, DB::table('projects')->where('root_project_no', $source['no'])->where('entry_type', 'version_up')->count());
        } finally { DB::rollBack(); }
    }
    public function test_mysql_manual_and_import_drafts_activate_with_route_parity(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        try {
            $user = User::create(['id' => 'mysql-parity-designer', 'name' => 'Designer', 'email' => 'mysql-parity@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $this->actingAs($user, 'web');
            foreach ([['converting', 'by_design'], ['converting', 'by_production'], ['offset', '']] as $index => [$type, $route]) {
                $direct = $this->postJson('/api/v1/projects', [
                    'entryType' => 'new', 'preparationType' => $type, 'convertingRoute' => $route,
                    'mainData' => ['custName' => "MySQL Direct $index", 'partNo' => "DIRECT-$index", 'component' => 'Box'],
                ])->assertCreated()->json('data.project');
                $manual = $this->postJson('/api/v1/projects', [
                    'saveMode' => 'draft', 'entryType' => 'new', 'preparationType' => '', 'convertingRoute' => '',
                    'mainData' => ['custName' => "MySQL Manual $index", 'component' => 'Box'],
                ])->assertCreated()->json('data.project');
                $this->assertSame($manual['no'], $manual['mainData']['mcNo']);
                $import = $this->post('/api/v1/projects/import', ['file' => $this->workbook(1, [[
                    'custName' => "MySQL Imported $index", 'partNo' => "IMPORTED-$index",
                    'preparationType' => $type, 'convertingRoute' => $route,
                ]]), 'confirmed' => '1', 'rows' => [2]])->assertCreated()->json('data.created.0');
                $draftIds = [$manual['id'], $import['projectId']];
                foreach ($draftIds as $id) {
                    $draft = $this->getJson("/api/v1/projects/$id")->assertOk()->json('data.project');
                    $this->assertSame('draft', $draft['workflow']['currentStatus']);
                    $main = $draft['mainData'];
                    $main['partNo'] = $main['partNo'] ?: "MANUAL-$index";
                    $active = $this->postJson("/api/v1/projects/$id/actions", [
                        'action' => 'draft_activate', 'lockVersion' => 0,
                        'values' => ['preparationType' => $type, 'convertingRoute' => $route, 'mainData' => $main],
                    ])->assertOk()->json('data.project');
                    $this->assertSame($draft['no'], $active['no']);
                    $this->assertSame($direct['stage'], $active['stage']);
                    $this->assertSame($direct['process'], $active['process']);
                    $this->assertSame($direct['status'], $active['status']);
                    $this->assertSame($direct['workflow']['currentStatus'], $active['workflow']['currentStatus']);
                    $this->assertSame($type === 'offset' ? 1 : 0, DB::table('process_history')->where('project_id', $id)->where('process', 'Prepress')->count());
                    $this->assertSame(0, DB::table('offset_spks')->where('project_id', $id)->count());
                    $this->postJson("/api/v1/projects/$id/actions", [
                        'action' => 'draft_activate', 'lockVersion' => 1,
                        'values' => ['preparationType' => $type, 'convertingRoute' => $route, 'mainData' => $main],
                    ])->assertStatus(422);
                }
            }
        } finally { DB::rollBack(); }
    }
    public function test_mysql_project_list_orders_equal_timestamp_import_rows_after_manual_projects(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        DB::beginTransaction();
        try {
            $user = User::create(['id' => 'mysql-sort-designer', 'name' => 'Designer', 'email' => 'mysql-sort@example.test', 'role' => 'Designer', 'status' => 'Active']);
            $this->actingAs($user, 'web');
            Carbon::setTestNow('2027-01-02 09:00:00');
            $old = $this->postJson('/api/v1/projects', [
                'entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design',
                'mainData' => ['custName' => 'MySQL Old', 'partNo' => 'MYSQL-OLD', 'component' => 'Box'],
            ])->assertCreated()->json('data.project');
            Carbon::setTestNow('2027-01-02 10:00:00');
            $first = $this->post('/api/v1/projects/import', [
                'file' => $this->workbook(3, [
                    ['custName' => 'Sharp'], ['custName' => 'Panasonic'], ['custName' => 'Epson'],
                ]), 'confirmed' => '1', 'rows' => [2, 3, 4],
            ])->assertCreated()->json('data.created');
            $this->assertSame([2, 3, 4], array_column($first, 'row'));
            $firstSequence = (int) substr($old['no'], -4);
            $this->assertSame(array_map(fn ($n) => 'S27'.str_pad((string) ($firstSequence + $n), 4, '0', STR_PAD_LEFT), [1, 2, 3]),
                array_column($first, 'sampleNumber'));
            $this->assertSame(1, DB::table('projects')->whereIn('id', array_column($first, 'projectId'))->distinct()->count('created_at'));
            Carbon::setTestNow('2027-01-02 11:00:00');
            $second = $this->post('/api/v1/projects/import', [
                'file' => $this->workbook(2, [['custName' => 'Canon', 'partNo' => 'MYSQL-CANON'], ['custName' => 'Brother', 'partNo' => 'MYSQL-BROTHER']]),
                'confirmed' => '1', 'rows' => [2, 3],
            ])->assertCreated()->json('data.created');
            $this->assertSame(array_map(fn ($n) => 'S27'.str_pad((string) ($firstSequence + $n), 4, '0', STR_PAD_LEFT), [4, 5]),
                array_column($second, 'sampleNumber'));
            Carbon::setTestNow('2027-01-02 12:00:00');
            $this->postJson('/api/v1/projects/'.$old['id'].'/actions', [
                'action' => 'edit', 'lockVersion' => 0,
                'values' => ['mainData' => ['custName' => 'MySQL Old Edited', 'component' => 'Box'], 'preparationType' => 'converting'],
            ])->assertOk();
            $actual = array_column($this->getJson('/api/v1/projects')->assertOk()->json('data.projects'), 'id');
            $expected = [
                $second[1]['projectId'], $second[0]['projectId'], $first[2]['projectId'],
                $first[1]['projectId'], $first[0]['projectId'], $old['id'],
            ];
            $this->assertSame($expected, array_values(array_intersect($actual, $expected)));
        } finally { Carbon::setTestNow(); DB::rollBack(); }
    }
    private function workbook(int $projectRows = 1, array $patches = []): UploadedFile {
        $headers = array_values(app(XlsxProjectImportService::class)->fields());
        $values = array_fill_keys(array_keys(app(XlsxProjectImportService::class)->fields()), '');
        $values = array_replace($values, ['mcNo' => '00009', 'custName' => 'MySQL Customer', 'partNo' => 'PN-00009', 'component' => 'Box']);
        $xml = '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
        $rows = [$headers];
        for ($i = 0; $i < $projectRows; $i++) {
            $itemValues = array_replace($values, $patches[$i] ?? []);
            $itemValues['mcNo'] = str_pad((string) (9 + $i), 5, '0', STR_PAD_LEFT);
            if (! array_key_exists('partNo', $patches[$i] ?? [])) $itemValues['partNo'] = 'PN-'.$itemValues['mcNo'];
            $item = array_values($itemValues);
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
                'values' => ['preparationType' => 'converting', 'convertingRoute' => 'by_design', 'mainData' => ['mcNo' => '00009', 'custName' => 'MySQL Customer', 'partNo' => 'PN-00009', 'component' => 'Box']]])->assertOk();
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
            $created = $this->post('/api/v1/projects/import', ['file' => $file, 'confirmed' => '1', 'rows' => ['4', '2', '3']])
                ->assertCreated()->assertJsonPath('data.count', 3)->json('data.created');
            $ids = array_column($created, 'projectId');
            $this->assertSame([2, 3, 4], array_column($created, 'row'));
            $this->assertCount(3, array_unique(array_column($created, 'sampleNumber')));
            $this->assertSame([1, 2], [
                (int) substr($created[1]['sampleNumber'], -4) - (int) substr($created[0]['sampleNumber'], -4),
                (int) substr($created[2]['sampleNumber'], -4) - (int) substr($created[0]['sampleNumber'], -4),
            ]);
            $this->assertSame(3, DB::table('project_workflows')->whereIn('project_id', $ids)->where('current_status', 'draft')->count());
            $this->assertSame(3, DB::table('project_main_data')->whereIn('project_id', $ids)->whereIn('mc_no', ['00009', '00010', '00011'])->count());
            $retried = $this->post('/api/v1/projects/import', ['file' => $file, 'confirmed' => '1', 'rows' => ['2', '3', '4']])
                ->assertCreated()->assertJsonPath('data.count', 0)->json('data.created');
            $this->assertSame(array_column($created, 'sampleNumber'), array_column($retried, 'sampleNumber'));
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

    public function test_mysql_new_project_identity_blocks_duplicate_and_serializes_creators(): void {
        $this->assertSame('cots_testing', DB::selectOne('SELECT DATABASE() db')->db);
        $this->assertSame('cots_test@127.0.0.1', DB::selectOne('SELECT CURRENT_USER() account')->account);
        $identity = app(NewProjectIdentity::class);
        $identity->runLocked(function () {
            config(['database.connections.partno_probe' => config('database.connections.mysql')]);
            try {
                $probe = DB::connection('partno_probe');
                $this->assertSame('cots_testing', $probe->selectOne('SELECT DATABASE() db')->db);
                $this->assertSame(0, (int) $probe->selectOne("SELECT GET_LOCK('cots:new-project-identity', 0) AS acquired")->acquired);
            } finally { DB::disconnect('partno_probe'); }
        });
        DB::beginTransaction();
        try {
            $user = User::create(['id' => 'mysql-partno-designer', 'name' => 'Designer', 'email' => 'mysql-partno@example.test',
                'role' => 'Designer', 'status' => 'Active']);
            $this->actingAs($user, 'web');
            $input = ['entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design',
                'mainData' => ['mcNo' => '00009', 'custName' => 'MySQL Part Customer', 'partNo' => '00042', 'component' => 'Box']];
            $first = $this->postJson('/api/v1/projects', $input)->assertCreated()->json('data.project');
            $this->postJson('/api/v1/projects', [...$input, 'mainData' => [...$input['mainData'],
                'custName' => ' mysql  part customer ', 'partNo' => ' 00042 ', 'mcNo' => '00010']])->assertStatus(422);
            $this->assertDatabaseHas('project_main_data', ['project_id' => $first['id'], 'part_no' => '00042']);
            $second = $this->postJson('/api/v1/projects', [...$input, 'mainData' => [...$input['mainData'],
                'custName' => 'Other Customer']])->assertCreated()->json('data.project');
            $this->assertNotSame($first['id'], $second['id']);
            $this->assertSame(2, DB::table('project_main_data')->where('part_no', '00042')->count());
        } finally { DB::rollBack(); }
    }
}
