<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\ProjectService;
use App\Services\XlsxProjectImportService;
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
        return array_values(array_replace($data, ['mcNo' => '00042', 'custName' => 'Customer A', 'component' => 'Box'], $patch));
    }
    private function import(UploadedFile $file, array $rows = [2]) {
        return $this->post('/api/v1/projects/import', ['file' => $file, 'confirmed' => '1', 'rows' => $rows]);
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
            $main = ['mcNo' => '0004'.$index, 'custName' => 'Customer A', 'component' => 'Box'];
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
