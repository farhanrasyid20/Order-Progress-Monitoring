<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use App\Services\ProjectService;
use App\Services\SampleNumberGenerator;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class SampleNumberGeneratorTest extends TestCase {
    use RefreshDatabase;

    protected function tearDown(): void {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function actor(): User {
        return User::create(['id' => 'number-designer', 'name' => 'Designer', 'email' => 'number@example.test',
            'role' => 'Designer', 'status' => 'Active']);
    }

    private function input(string $customer, string $partNo): array {
        return ['entryType' => 'new', 'previousProjectCode' => '', 'preparationType' => 'converting',
            'convertingRoute' => 'by_design', 'pic' => '', 'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
            'mainData' => ['custName' => $customer, 'partNo' => $partNo, 'component' => 'Box']];
    }

    private function oldProject(string $code): void {
        Project::create(['id' => 'legacy-'.$code, 'project_no' => $code, 'root_project_no' => $code,
            'customer' => 'Legacy', 'product' => 'Box']);
    }

    public function test_all_creation_paths_share_annual_sequence_and_draft_activation_keeps_number(): void {
        Carbon::setTestNow('2027-01-02 09:00:00 UTC');
        $actor = $this->actor();
        $service = app(ProjectService::class);
        $this->oldProject('2612999');
        $manual = $service->create($this->input('Manual', 'P1'), $actor);
        $draft = $service->createManualDraft($this->input('Draft', ''), $actor);
        $import = $service->createImportedDraft($this->input('Import', 'P3'), $actor);
        $version = $service->create([...$this->input('Manual', 'P1'), 'entryType' => 'version_up',
            'previousProjectCode' => $manual->project_no], $actor);
        $this->assertSame(['S270001', 'S270002', 'S270003', 'S270004'],
            [$manual->project_no, $draft->project_no, $import->project_no, $version->project_no]);
        $this->assertSame($manual->project_no, $version->root_project_no);
        $this->assertSame($draft->project_no, $draft->fresh()->project_no);
        $this->assertSame('2612999', Project::find('legacy-2612999')->project_no);
    }

    public function test_jakarta_new_year_rollover_and_sequence_limit(): void {
        $this->oldProject('S260027');
        Carbon::setTestNow('2026-12-31 16:59:59 UTC');
        $this->assertSame('S260028', app(SampleNumberGenerator::class)->next());
        Carbon::setTestNow('2026-12-31 17:00:00 UTC');
        $this->assertSame('S270001', app(SampleNumberGenerator::class)->next());
        $this->oldProject('S279999');
        $this->expectException(ValidationException::class);
        app(SampleNumberGenerator::class)->next();
    }

    public function test_legacy_reference_and_cancelled_number_remain_usable_without_reallocation(): void {
        Carbon::setTestNow('2027-01-02 09:00:00 UTC');
        $this->oldProject('2612006');
        $source = Project::findOrFail('legacy-2612006');
        $source->mainData()->create(['mc_no' => '2612006', 'cust_name' => 'Legacy', 'part_no' => 'LEGACY-P', 'component' => 'Box']);
        $source->workflow()->create(['preparation_type' => 'converting', 'converting_route' => 'by_design',
            'current_status' => 'completed', 'updated_at' => now()]);
        $this->oldProject('S270005');
        Project::findOrFail('legacy-S270005')->workflow()->create(['preparation_type' => 'converting',
            'converting_route' => 'by_design', 'current_status' => 'cancelled', 'updated_at' => now()]);
        $version = app(ProjectService::class)->create([
            ...$this->input('Legacy', 'LEGACY-P'), 'entryType' => 'version_up',
            'previousProjectCode' => '2612006',
        ], $this->actor());
        $this->assertSame('S270006', $version->project_no);
        $this->assertSame('2612006', $version->root_project_no);
        $this->assertSame($source->id, $version->source_project_id);
        $this->assertSame('2612006', $source->fresh()->project_no);
    }
}
