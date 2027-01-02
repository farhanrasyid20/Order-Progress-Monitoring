<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\ProjectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class PartNoProjectTest extends TestCase {
    use RefreshDatabase;

    private function actor(): User {
        return User::create(['id' => 'part-no-designer', 'name' => 'Designer', 'email' => 'partno@example.test',
            'role' => 'Designer', 'status' => 'Active']);
    }

    private function input(string $customer = 'Customer A', string $partNo = '00042', string $mcNo = 'MC-1'): array {
        return ['entryType' => 'new', 'preparationType' => 'converting', 'convertingRoute' => 'by_design',
            'mainData' => ['custName' => $customer, 'partNo' => $partNo, 'mcNo' => $mcNo, 'component' => 'Box']];
    }

    public function test_new_project_requires_part_no_and_keeps_leading_zeroes(): void {
        $this->actingAs($this->actor(), 'web');
        $this->postJson('/api/v1/projects', $this->input(partNo: '   '))->assertStatus(422)
            ->assertJsonStructure(['error' => ['details' => ['mainData.partNo']]]);
        $this->assertSame(0, DB::table('projects')->count());
        $created = $this->postJson('/api/v1/projects', $this->input())->assertCreated()->json('data.project');
        $this->assertSame('00042', $created['mainData']['partNo']);
        $this->assertDatabaseHas('project_main_data', ['project_id' => $created['id'], 'part_no' => '00042']);
    }

    public function test_customer_and_part_no_are_the_business_identity_not_mc_no(): void {
        $this->actingAs($this->actor(), 'web');
        $first = $this->postJson('/api/v1/projects', $this->input())->assertCreated()->json('data.project');
        $this->postJson('/api/v1/projects', $this->input('  customer   a ', '  00042  ', 'MC-2'))
            ->assertStatus(422)->assertJsonStructure(['error' => ['details' => ['mainData.partNo']]]);
        $second = $this->postJson('/api/v1/projects', $this->input('Customer B', '00042', 'MC-1'))->assertCreated()->json('data.project');
        $third = $this->postJson('/api/v1/projects', $this->input('Customer A', '00043', 'MC-1'))->assertCreated()->json('data.project');
        $this->assertSame(3, DB::table('projects')->count());
        $this->assertNotSame($first['id'], $second['id']);
        $this->assertNotSame($first['id'], $third['id']);
        $this->assertSame(3, DB::table('project_main_data')->where('mc_no', 'MC-1')->count());
    }

    public function test_old_blank_part_no_project_can_continue_and_version_up_can_reuse_part_no(): void {
        $actor = $this->actor();
        $this->actingAs($actor, 'web');
        $legacy = app(ProjectService::class)->create([
            ...$this->input('Legacy Customer', '') , 'previousProjectCode' => '', 'pic' => '',
            'projectDate' => '', 'deadline' => '', 'drawingLink' => '',
        ], $actor);
        $this->assertDatabaseHas('project_main_data', ['project_id' => $legacy->id, 'part_no' => '']);
        $this->postJson("/api/v1/projects/{$legacy->id}/actions", ['action' => 'preparation', 'lockVersion' => 0,
            'values' => ['route' => 'by_design', 'materialRequested' => true]])->assertOk();
        $source = $this->postJson('/api/v1/projects', $this->input())->assertCreated()->json('data.project');
        $this->postJson('/api/v1/projects', [
            ...$this->input(), 'entryType' => 'version_up', 'previousProjectCode' => 'UNKNOWN-SAMPLE',
        ])->assertStatus(422);
        $version = $this->postJson('/api/v1/projects', [
            ...$this->input(), 'entryType' => 'version_up', 'previousProjectCode' => $source['no'],
            'requestKey' => '2a1ad51a-56e0-40ab-9130-6938b7317e14',
        ])->assertCreated()->json('data.project');
        $this->assertSame($source['id'], DB::table('projects')->where('id', $version['id'])->value('source_project_id'));
        $this->assertSame('00042', $version['mainData']['partNo']);
    }
}
