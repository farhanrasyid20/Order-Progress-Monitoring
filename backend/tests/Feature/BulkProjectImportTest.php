<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\ProjectService;
use App\Services\XlsxProjectImportService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;
use ZipArchive;

class BulkProjectImportTest extends TestCase {
    use RefreshDatabase;

    private function actor(string $role = 'Designer'): User {
        return User::create(['id' => 'bulk-'.$role, 'name' => $role, 'email' => strtolower($role).'@bulk.test', 'role' => $role, 'status' => 'Active']);
    }
    private function column(int $index): string {
        $label = '';
        while ($index > 0) { $index--; $label = chr(65 + $index % 26).$label; $index = intdiv($index, 26); }
        return $label;
    }
    private function workbook(array $rows, ?array $headers = null, bool $formula = false, bool $numericCode = false, bool $sharedStrings = false): UploadedFile {
        $headers ??= array_values(app(XlsxProjectImportService::class)->fields());
        $strings = []; $stringIndex = [];
        $xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
        foreach ([$headers, ...$rows] as $offset => $values) {
            $number = $offset + 1; $xml .= '<row r="'.$number.'">';
            foreach (array_values($values) as $index => $value) {
                if ($sharedStrings && $value === '') continue;
                $ref = $this->column($index + 1).$number;
                if ($sharedStrings && ! array_key_exists((string) $value, $stringIndex)) {
                    $stringIndex[(string) $value] = count($strings); $strings[] = (string) $value;
                }
                $xml .= $formula && $number === 2 && $index === 0 ? '<c r="'.$ref.'"><f>1+1</f><v>2</v></c>' :
                    ($numericCode && $number === 2 && $index === 0 ? '<c r="'.$ref.'"><v>42</v></c>' :
                    ($sharedStrings ? '<c r="'.$ref.'" t="s"><v>'.$stringIndex[(string) $value].'</v></c>' :
                    '<c r="'.$ref.'" t="inlineStr"><is><t>'.htmlspecialchars((string) $value, ENT_XML1).'</t></is></c>'));
            }
            $xml .= '</row>';
        }
        $xml .= '</sheetData></worksheet>';
        $path = tempnam(sys_get_temp_dir(), 'cots-xlsx-');
        $zip = new ZipArchive(); $zip->open($path, ZipArchive::OVERWRITE);
        $zip->addFromString('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
        $zip->addFromString('xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>');
        $zip->addFromString('xl/worksheets/sheet1.xml', $xml);
        if ($sharedStrings) $zip->addFromString('xl/sharedStrings.xml', '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'.implode('', array_map(fn ($value) => '<si><t>'.htmlspecialchars($value, ENT_XML1).'</t></si>', $strings)).'</sst>');
        $zip->close();
        $file = UploadedFile::fake()->createWithContent('projects.xlsx', file_get_contents($path));
        unlink($path);
        return $file;
    }
    private function row(array $patch = []): array {
        $data = array_fill_keys(array_keys(app(XlsxProjectImportService::class)->fields()), '');
        $base = array_replace(['mcNo' => '00042', 'custName' => 'Customer A', 'component' => 'Box'], $patch);
        $base['partNo'] = $patch['partNo'] ?? 'PN-'.($base['mcNo'] ?: '00042');
        return array_values(array_replace($data, $base));
    }
    private function import(UploadedFile $file, array $rows = [2]) {
        return $this->post('/api/v1/projects/import', ['file' => $file, 'confirmed' => '1', 'rows' => $rows]);
    }

    public function test_manual_and_import_drafts_activate_to_the_same_workflow_as_direct_creation(): void {
        $this->actingAs($this->actor(), 'web');
        foreach ([['converting', 'by_design'], ['converting', 'by_production'], ['offset', '']] as $index => [$type, $route]) {
            $input = fn (string $customer, string $partNo, string $mcNo) => [
                'entryType' => 'new', 'preparationType' => $type, 'convertingRoute' => $route,
                'mainData' => ['mcNo' => $mcNo, 'custName' => $customer, 'partNo' => $partNo, 'component' => 'Box'],
            ];
            $direct = $this->postJson('/api/v1/projects', $input("Direct $index", "DIRECT-$index", "1000$index"))
                ->assertCreated()->json('data.project');
            $manualDraft = $this->postJson('/api/v1/projects', [
                ...$input("Manual $index", '', ''), 'saveMode' => 'draft',
                'preparationType' => '', 'convertingRoute' => '',
            ])->assertCreated()->json('data.project');
            $this->assertSame($manualDraft['no'], $manualDraft['mainData']['mcNo']);
            $imported = $this->import($this->workbook([$this->row([
                'mcNo' => "3000$index", 'custName' => "Imported $index", 'partNo' => "IMPORTED-$index",
                'preparationType' => $type, 'convertingRoute' => $route,
            ])]))->assertCreated()->json('data.created.0');
            $importDraft = $this->getJson('/api/v1/projects/'.$imported['projectId'])->assertOk()->json('data.project');
            foreach ([$manualDraft, $importDraft] as $draft) {
                $id = $draft['id'];
                $this->assertSame('draft', $draft['workflow']['currentStatus']);
                $this->assertSame('order', $draft['stage']);
                $this->assertSame([], $draft['workflow']['preparationOrders']);
                $this->assertSame(0, DB::table('project_preparation_selections')->where('project_id', $id)->count());
                $this->assertSame(0, DB::table('offset_spks')->where('project_id', $id)->count());
                $this->postJson("/api/v1/projects/$id/actions", ['action' => 'preparation', 'lockVersion' => 0,
                    'values' => ['route' => 'by_design']])->assertStatus(422);
                $main = $draft['mainData'];
                $main['partNo'] = $main['partNo'] ?: "MANUAL-$index";
                $saved = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_save', 'lockVersion' => 0,
                    'values' => ['mainData' => $main, 'preparationType' => $type, 'convertingRoute' => $route]])->assertOk()->json('data.project');
                $this->assertSame('draft', $saved['workflow']['currentStatus']);
                $this->assertSame($type, $saved['workflow']['preparationType']);
                $this->assertSame($route ?: null, $saved['workflow']['convertingRoute']);
                $this->assertSame('order', $saved['stage']);
                $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_activate', 'lockVersion' => 0,
                    'values' => ['mainData' => [...$main, 'partNo' => ''], 'preparationType' => $type, 'convertingRoute' => $route]])->assertStatus(409);
                $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_activate', 'lockVersion' => 1,
                    'values' => ['mainData' => [...$main, 'partNo' => ''], 'preparationType' => $type, 'convertingRoute' => $route]])->assertStatus(422);
                $this->assertDatabaseHas('project_workflows', ['project_id' => $id, 'current_status' => 'draft']);
                $active = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_activate', 'lockVersion' => 1,
                    'values' => ['mainData' => $main, 'preparationType' => $type, 'convertingRoute' => $route]])->assertOk()->json('data.project');
                foreach (['currentStage', 'currentProcess', 'currentStatus', 'progress'] as $field)
                    $this->assertSame($direct['workflow'][$field], $active['workflow'][$field]);
                foreach (['process', 'status', 'stage', 'progress'] as $field) $this->assertSame($direct[$field], $active[$field]);
                $this->assertSame($draft['id'], $active['id']);
                $this->assertSame($draft['no'], $active['no']);
                $this->assertSame($main['partNo'], $active['mainData']['partNo']);
                $this->assertSame(0, DB::table('project_preparation_selections')->where('project_id', $id)->count());
                $this->assertSame(0, DB::table('offset_spks')->where('project_id', $id)->count());
                $this->assertSame($type === 'offset' ? 1 : 0, DB::table('process_history')->where('project_id', $id)->where('process', 'Prepress')->count());
                $count = DB::table('process_history')->where('project_id', $id)->count();
                $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_activate', 'lockVersion' => 2,
                    'values' => ['mainData' => $main, 'preparationType' => $type, 'convertingRoute' => $route]])->assertStatus(422);
                $this->assertSame($count, DB::table('process_history')->where('project_id', $id)->count());
                if ($type === 'converting') {
                    $prepared = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'preparation', 'lockVersion' => 2,
                        'values' => ['route' => $route, 'materialRequested' => true,
                            'preparationOrders' => $route === 'by_production' ? ['tooling', 'rubber'] : []]])->assertOk()->json('data.project');
                    $this->assertSame('design-progress', $prepared['stage']);
                    $this->assertSame($route === 'by_production' ? ['tooling', 'rubber'] : [], $prepared['workflow']['preparationOrders']);
                    $this->assertTrue($prepared['workflow']['materialRequested']);
                    $this->assertSame($route === 'by_production' ? 2 : 0, DB::table('project_preparation_selections')->where('project_id', $id)->count());
                }
            }
        }
    }

    public function test_activation_rejects_a_part_no_taken_after_draft_creation_without_mutating_the_draft(): void {
        $this->actingAs($this->actor(), 'web');
        $draft = $this->postJson('/api/v1/projects', [
            'saveMode' => 'draft', 'entryType' => 'new', 'preparationType' => '', 'convertingRoute' => '',
            'mainData' => ['mcNo' => 'DRAFT-1', 'custName' => 'Same Customer', 'component' => 'Box'],
        ])->assertCreated()->json('data.project');
        $this->postJson('/api/v1/projects', [
            'entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design',
            'mainData' => ['custName' => 'Same Customer', 'partNo' => 'TAKEN', 'component' => 'Box'],
        ])->assertCreated();
        $id = $draft['id'];
        $before = DB::table('process_history')->where('project_id', $id)->count();
        $this->postJson("/api/v1/projects/$id/actions", [
            'action' => 'draft_activate', 'lockVersion' => 0,
            'values' => ['mainData' => ['mcNo' => 'DRAFT-1', 'custName' => ' same  customer ', 'partNo' => ' taken ', 'component' => 'Box'],
                'preparationType' => 'converting', 'convertingRoute' => 'by_design'],
        ])->assertStatus(422)->assertJsonStructure(['error' => ['details' => ['mainData.partNo']]]);
        $this->assertDatabaseHas('project_workflows', ['project_id' => $id, 'current_status' => 'draft']);
        $this->assertSame(0, DB::table('projects')->where('id', $id)->value('lock_version'));
        $this->assertSame($before, DB::table('process_history')->where('project_id', $id)->count());
        $this->postJson("/api/v1/projects/$id/actions", [
            'action' => 'draft_activate', 'lockVersion' => 0,
            'values' => ['mainData' => ['mcNo' => 'DRAFT-1', 'custName' => 'Same Customer', 'partNo' => 'AVAILABLE', 'component' => 'Box'],
                'preparationType' => 'converting', 'convertingRoute' => 'by_design'],
        ])->assertOk()->assertJsonPath('data.project.workflow.currentStatus', 'new');
    }

    public function test_project_list_uses_creation_time_and_creation_sequence_across_manual_and_imported_projects(): void {
        $this->actingAs($this->actor(), 'web');
        $manual = function (string $customer, string $partNo): array {
            return $this->postJson('/api/v1/projects', [
                'entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design',
                'mainData' => ['custName' => $customer, 'partNo' => $partNo, 'component' => 'Box'],
            ])->assertCreated()->json('data.project');
        };
        try {
            Carbon::setTestNow('2027-01-02 09:00:00');
            $old = $manual('Old', 'OLD');
            Carbon::setTestNow('2027-01-02 10:00:00');
            $first = $this->import($this->workbook([
                $this->row(['mcNo' => '00101', 'custName' => 'Sharp']),
                $this->row(['mcNo' => '00102', 'custName' => 'Panasonic']),
                $this->row(['mcNo' => '00103', 'custName' => 'Epson']),
            ]), [2, 3, 4])->assertCreated()->json('data.created');
            $this->assertSame([2, 3, 4], array_column($first, 'row'));
            $this->assertSame(3, count(array_unique(array_column($first, 'sampleNumber'))));
            $this->assertSame(1, DB::table('projects')->whereIn('id', array_column($first, 'projectId'))->distinct()->count('created_at'));
            Carbon::setTestNow('2027-01-02 11:00:00');
            $middle = $manual('Middle', 'MIDDLE');
            Carbon::setTestNow('2027-01-02 12:00:00');
            $second = $this->import($this->workbook([
                $this->row(['mcNo' => '00201', 'custName' => 'Canon']),
                $this->row(['mcNo' => '00202', 'custName' => 'Brother']),
            ]), [2, 3])->assertCreated()->json('data.created');
            Carbon::setTestNow('2027-01-02 13:00:00');
            $new = $manual('Newest', 'NEWEST');
            Carbon::setTestNow('2027-01-02 14:00:00');
            $this->postJson('/api/v1/projects/'.$old['id'].'/actions', [
                'action' => 'edit', 'lockVersion' => 0,
                'values' => ['mainData' => ['custName' => 'Old Edited', 'component' => 'Box'], 'preparationType' => 'converting'],
            ])->assertOk();
            $ids = array_column($this->getJson('/api/v1/projects')->assertOk()->json('data.projects'), 'id');
            $this->assertSame([
                $new['id'], $second[1]['projectId'], $second[0]['projectId'], $middle['id'],
                $first[2]['projectId'], $first[1]['projectId'], $first[0]['projectId'], $old['id'],
            ], $ids);
        } finally { Carbon::setTestNow(); }
    }

    public function test_preview_is_read_only_and_import_creates_unique_drafts_without_preparation(): void {
        $this->actingAs($this->actor(), 'web');
        $this->getJson('/api/v1/projects/import/schema')->assertOk()->assertJsonPath('data.required.0', 'mcNo');
        $file = $this->workbook([$this->row(), $this->row(['mcNo' => '00043', 'custName' => 'Customer B'])]);
        $preview = $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()->json('data');
        $this->assertSame(['total' => 2, 'valid' => 2, 'invalid' => 0, 'duplicate' => 0], $preview['summary']);
        $this->assertSame('00042', $preview['rows'][0]['mcNo']);
        $this->assertSame(0, DB::table('projects')->count());
        $created = $this->import($file, [2,3])->assertCreated()->json('data');
        $this->assertSame(2, $created['count']);
        $this->assertCount(2, array_unique(array_column($created['created'], 'sampleNumber')));
        $this->assertSame(2, DB::table('project_workflows')->where('current_status', 'draft')->whereNull('preparation_type')->count());
        $this->assertSame(0, DB::table('project_preparation_selections')->count());
        $this->assertSame(0, DB::table('requirements')->count());
        $this->assertDatabaseHas('project_main_data', ['mc_no' => '00042', 'cust_name' => 'Customer A']);
        $this->assertSame(2, DB::table('process_history')->where('process', 'bulk_import_draft')->count());
        $this->assertSame(2, DB::table('audit_events')->where('action', 'bulk_import_created')->count());
        $retry = $this->import($file, [2,3])->assertCreated()->json('data');
        $this->assertSame(0, $retry['count']);
        $this->assertSame(2, DB::table('projects')->count());
        $this->assertSame(2, $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()->json('data.summary.duplicate'));
    }

    public function test_three_workflow_routes_import_as_drafts_without_activating_preparation(): void {
        $this->actingAs($this->actor('Superadmin'), 'web');
        $file = $this->workbook([
            $this->row(['mcNo' => '000901', 'custName' => 'Sharp', 'preparationType' => 'converting', 'convertingRoute' => 'by_design']),
            $this->row(['mcNo' => '000902', 'custName' => 'Panasonic', 'preparationType' => 'converting', 'convertingRoute' => 'by_production']),
            $this->row(['mcNo' => '000903', 'custName' => 'Epson', 'preparationType' => 'offset']),
        ]);
        $this->post('/api/v1/projects/import/preview', ['file' => $file])
            ->assertOk()->assertJsonPath('data.summary.valid', 3);
        $this->assertSame(0, DB::table('projects')->count());
        $this->import($file, [2, 3, 4])->assertCreated()->assertJsonPath('data.count', 3);
        $this->assertSame(3, DB::table('project_workflows')->where('current_status', 'draft')->count());
        $this->assertSame(0, DB::table('project_preparation_selections')->count());
        $this->assertSame(0, DB::table('requirements')->count());
        $this->import($file, [2, 3, 4])->assertCreated()->assertJsonPath('data.count', 0);
        $this->assertSame(3, DB::table('projects')->count());
    }

    public function test_multipart_string_excel_row_numbers_are_normalized_after_validation(): void {
        $this->actingAs($this->actor('Superadmin'), 'web');
        $file = $this->workbook([
            $this->row(['mcNo' => '000901', 'custName' => 'Sharp', 'preparationType' => 'converting', 'convertingRoute' => 'by_design']),
            $this->row(['mcNo' => '000902', 'custName' => 'Panasonic', 'preparationType' => 'converting', 'convertingRoute' => 'by_production']),
            $this->row(['mcNo' => '000903', 'custName' => 'Epson', 'preparationType' => 'offset']),
        ]);
        $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()
            ->assertJsonPath('data.rows.0.row', 2)
            ->assertJsonPath('data.rows.1.convertingRoute', 'by_production');
        $this->post('/api/v1/projects/import', ['file' => $file, 'confirmed' => '1', 'rows' => ['2', '2']])->assertStatus(422);
        $this->assertSame(0, DB::table('projects')->count());
        $this->post('/api/v1/projects/import', ['file' => $file, 'confirmed' => '1', 'rows' => ['2', '3', '4']])
            ->assertCreated()->assertJsonPath('data.count', 3);
        $this->assertSame(3, DB::table('project_workflows')->where('current_status', 'draft')->count());
    }

    public function test_preview_reads_shared_strings_and_missing_optional_cells(): void {
        $this->actingAs($this->actor(), 'web');
        $file = $this->workbook([$this->row(['mcNo' => '000045', 'custName' => 'Excel Customer'])], sharedStrings: true);
        $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()
            ->assertJsonPath('data.summary.valid', 1)
            ->assertJsonPath('data.rows.0.mcNo', '000045');
        $this->assertSame(0, DB::table('projects')->count());
    }

    public function test_invalid_duplicate_and_unsafe_rows_are_rejected_without_partial_writes(): void {
        $this->actingAs($this->actor(), 'web');
        $file = $this->workbook([$this->row(), $this->row(), $this->row(['mcNo' => '', 'custName' => ''])]);
        $preview = $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()->json('data');
        $this->assertSame(['total' => 3, 'valid' => 1, 'invalid' => 1, 'duplicate' => 1], $preview['summary']);
        $this->import($file, [2,3])->assertStatus(422);
        $this->assertSame(0, DB::table('projects')->count());
        $this->import($file, [2])->assertCreated();
        $this->assertSame(1, DB::table('projects')->count());
        $this->post('/api/v1/projects/import/preview', ['file' => $this->workbook([$this->row()], ['Wrong Header'])])->assertStatus(422);
        $this->post('/api/v1/projects/import/preview', ['file' => UploadedFile::fake()->createWithContent('bad.xlsx', 'invalid')])->assertStatus(422);
        $this->post('/api/v1/projects/import/preview', ['file' => $this->workbook([$this->row()], null, true)])->assertStatus(422);
    }

    public function test_import_requires_creator_role_and_explicit_confirmation(): void {
        $this->actingAs($this->actor('QC'), 'web');
        $file = $this->workbook([$this->row()]);
        $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertForbidden();
        $this->post('/api/v1/projects/import', ['file' => $file, 'rows' => [2]])->assertForbidden();
        $this->assertSame(0, DB::table('projects')->count());
    }

    public function test_missing_zip_runtime_returns_service_unavailable_instead_of_api_500(): void {
        $this->actingAs($this->actor(), 'web');
        $this->app->instance(XlsxProjectImportService::class, new class extends XlsxProjectImportService {
            protected function zipAvailable(): bool { return false; }
        });
        $this->post('/api/v1/projects/import/preview', ['file' => UploadedFile::fake()->createWithContent('projects.xlsx', 'not-read')])
            ->assertStatus(503)->assertJsonPath('error.code', 'server_error');
        $this->assertSame(0, DB::table('projects')->count());
    }

    public function test_same_mc_number_is_not_treated_as_a_unique_project_identifier(): void {
        $this->actingAs($this->actor(), 'web');
        $file = $this->workbook([$this->row(), $this->row(['custName' => 'Another Customer'])]);
        $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()->assertJsonPath('data.summary.valid', 2);
        $this->import($file, [2,3])->assertCreated()->assertJsonPath('data.count', 2);
        $this->assertSame(2, DB::table('project_main_data')->where('mc_no', '00042')->count());
    }

    public function test_part_no_is_required_text_and_duplicate_rows_use_customer_and_part_no(): void {
        $this->actingAs($this->actor(), 'web');
        $file = $this->workbook([
            $this->row(['partNo' => '00042']),
            $this->row(['mcNo' => '00043', 'custName' => '  customer   a ', 'partNo' => '  00042  ']),
            $this->row(['mcNo' => '00042', 'partNo' => '00043']),
            $this->row(['custName' => 'Customer B', 'partNo' => '00042']),
            $this->row(['partNo' => '']),
        ]);
        $preview = $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()->json('data');
        $this->assertContains('partNo', $this->getJson('/api/v1/projects/import/schema')->json('data.required'));
        $this->assertSame(['valid','duplicate','valid','valid','invalid'], array_column($preview['rows'], 'status'));
        $this->assertSame('  00042  ', $preview['rows'][1]['partNo']);
        $this->assertStringContainsString('Excel row 2', implode(' ', $preview['rows'][1]['errors']));
        $this->import($file, [2,3])->assertStatus(422);
        $this->import($file, [6])->assertStatus(422);
        $this->assertSame(0, DB::table('projects')->count());
        $this->import($file, [2,4,5])->assertCreated()->assertJsonPath('data.count', 3);
        $this->assertSame(3, DB::table('project_main_data')->where('mc_no', '00042')->count());
        $this->assertDatabaseHas('project_main_data', ['part_no' => '00042']);
    }

    public function test_database_duplicate_is_blocked_but_version_up_reuses_source_part_no(): void {
        $this->actingAs($this->actor(), 'web');
        $sourceFile = $this->workbook([$this->row(['partNo' => '00042'])]);
        $source = $this->import($sourceFile)->assertCreated()->json('data.created.0');
        $sourceProject = $this->getJson('/api/v1/projects/'.$source['projectId'])->assertOk()->json('data.project');
        $this->postJson('/api/v1/projects/'.$source['projectId'].'/actions', [
            'action' => 'draft_activate', 'lockVersion' => 0,
            'values' => ['mainData' => $sourceProject['mainData'], 'preparationType' => 'converting', 'convertingRoute' => 'by_design'],
        ])->assertOk();
        $sameBusiness = $this->workbook([$this->row(['mcNo' => '00044', 'custName' => ' CUSTOMER  A ', 'partNo' => '00042'])]);
        $preview = $this->post('/api/v1/projects/import/preview', ['file' => $sameBusiness])->assertOk()->json('data.rows.0');
        $this->assertSame('duplicate', $preview['status']);
        $this->assertStringContainsString('database', implode(' ', $preview['errors']));
        $this->import($sameBusiness)->assertStatus(422);
        $versionFile = $this->workbook([$this->row(['entryType' => 'version_up', 'previousProjectCode' => $source['sampleNumber'],
            'mcNo' => '00045', 'partNo' => '00042', 'preparationType' => 'converting', 'convertingRoute' => 'by_design'])]);
        $this->post('/api/v1/projects/import/preview', ['file' => $versionFile])->assertOk()->assertJsonPath('data.summary.valid', 1);
        $version = $this->import($versionFile)->assertCreated()->json('data.created.0');
        $this->assertSame($source['projectId'], DB::table('projects')->where('id', $version['projectId'])->value('source_project_id'));
        $this->assertSame(2, DB::table('projects')->count());
    }

    public function test_invalid_dates_choices_and_file_extension_are_rejected(): void {
        $this->actingAs($this->actor(), 'web');
        $file = $this->workbook([$this->row(['projectDate' => '2026-02-30', 'preparationType' => 'unknown', 'printing' => 'Maybe'])]);
        $result = $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()->json('data');
        $this->assertSame('invalid', $result['rows'][0]['status']);
        $this->assertCount(3, $result['rows'][0]['errors']);
        $this->post('/api/v1/projects/import/preview', ['file' => UploadedFile::fake()->createWithContent('projects.csv', 'a,b,c')])->assertStatus(422);
        $this->post('/api/v1/projects/import/preview', ['file' => $this->workbook([$this->row()], null, false, true)])->assertStatus(422);
        $this->assertSame(0, DB::table('projects')->count());
    }

    public function test_material_choice_follows_the_selected_route(): void {
        $this->actingAs($this->actor(), 'web');
        $converting = $this->workbook([$this->row(['preparationType' => 'converting', 'convertingRoute' => 'by_design', 'boardQua' => 'BC Flute'])]);
        $this->post('/api/v1/projects/import/preview', ['file' => $converting])->assertOk()->assertJsonPath('data.summary.valid', 1);
        $offset = $this->workbook([$this->row(['preparationType' => 'offset', 'boardQua' => 'BC Flute'])]);
        $this->post('/api/v1/projects/import/preview', ['file' => $offset])->assertOk()->assertJsonPath('data.summary.invalid', 1);
    }

    public function test_import_specific_column_lengths_are_checked_during_preview(): void {
        $this->actingAs($this->actor(), 'web');
        $file = $this->workbook([$this->row(['previousProjectCode' => str_repeat('A', 129), 'pic' => str_repeat('P', 161)])]);
        $result = $this->post('/api/v1/projects/import/preview', ['file' => $file])->assertOk()->json('data');
        $this->assertSame('invalid', $result['rows'][0]['status']);
        $this->assertCount(2, $result['rows'][0]['errors']);
        $this->assertSame(0, DB::table('projects')->count());
    }

    public function test_database_failure_on_later_row_rolls_back_the_whole_import(): void {
        $this->actingAs($this->actor(), 'web');
        $this->app->instance(ProjectService::class, new class extends ProjectService {
            private int $calls = 0;
            public function createImportedDraft(array $input, User $actor): \App\Models\Project {
                $this->calls++;
                if ($this->calls === 2) throw new \RuntimeException('Injected database failure');
                return parent::createImportedDraft($input, $actor);
            }
        });
        $file = $this->workbook([$this->row(), $this->row(['mcNo' => '00043'])]);
        $this->import($file, [2,3])->assertStatus(500);
        $this->assertSame(0, DB::table('projects')->count());
        $this->assertSame(0, DB::table('audit_events')->count());
    }

    public function test_draft_save_and_activation_require_selected_route_and_keep_workflow_gate(): void {
        $this->actingAs($this->actor(), 'web');
        foreach ([['converting','by_design'], ['converting','by_production'], ['offset','']] as $index => [$type, $method]) {
            $file = $this->workbook([$this->row(['mcNo' => '0004'.$index])]);
            $created = $this->import($file)->assertCreated()->json('data.created.0');
            $id = $created['projectId'];
            $main = ['mcNo' => '0004'.$index, 'custName' => 'Customer A', 'partNo' => 'PN-0004'.$index, 'component' => 'Box'];
            $this->postJson("/api/v1/projects/$id/actions", ['action' => 'preparation', 'lockVersion' => 0, 'values' => ['route' => 'by_design']])->assertStatus(422);
            $saved = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_save', 'lockVersion' => 0,
                'values' => ['mainData' => $main, 'preparationType' => '', 'convertingRoute' => '', 'deadline' => '2027-01-15']])->assertOk()->json('data.project');
            $this->assertSame('draft', $saved['workflow']['currentStatus']);
            $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_activate', 'lockVersion' => 1,
                'values' => ['mainData' => $main, 'preparationType' => '', 'convertingRoute' => '']])->assertStatus(422);
            $active = $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_activate', 'lockVersion' => 1,
                'values' => ['mainData' => $main, 'preparationType' => $type, 'convertingRoute' => $method]])->assertOk()->json('data.project');
            $this->assertSame($type, $active['workflow']['preparationType']);
            $this->assertSame($type === 'offset' ? 'offset-prepress' : 'order', $active['stage']);
            $this->assertNotSame('draft', $active['workflow']['currentStatus']);
            $this->assertSame(0, DB::table('project_preparation_selections')->where('project_id', $id)->count());
        }
    }

    public function test_drawing_upload_stays_private_and_does_not_activate_import_draft(): void {
        Storage::fake('private');
        $this->actingAs($this->actor(), 'web');
        $id = $this->import($this->workbook([$this->row()]))->assertCreated()->json('data.created.0.projectId');
        $saved = $this->post("/api/v1/projects/$id/drawing", ['lockVersion' => 0,
            'designFile' => UploadedFile::fake()->createWithContent('drawing.pdf', '%PDF-1.7 drawing')])->assertOk()->json('data.project');
        $this->assertSame('draft', $saved['workflow']['currentStatus']);
        $this->assertSame('order', $saved['stage']);
        $this->assertTrue($saved['workflow']['drawingAvailable']);
        $this->assertSame(1, DB::table('file_assets')->where('source_kind', 'drawing')->count());
        $this->get("/api/v1/projects/$id/drawing")->assertOk();
        $fresh = $this->getJson("/api/v1/projects/$id")->assertOk()->json('data.project');
        $this->assertTrue($fresh['workflow']['drawingAvailable']);
        $this->postJson("/api/v1/projects/$id/actions", ['action' => 'draft_activate', 'lockVersion' => 1,
            'values' => ['preparationType' => 'converting', 'convertingRoute' => '',
                'mainData' => ['mcNo' => '00042', 'custName' => 'Customer A', 'component' => 'Box']]])->assertStatus(422);
        $this->assertDatabaseHas('project_workflows', ['project_id' => $id, 'preparation_type' => null, 'current_status' => 'draft']);
    }
}
