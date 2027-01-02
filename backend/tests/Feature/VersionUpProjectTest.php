<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class VersionUpProjectTest extends TestCase {
    use RefreshDatabase;

    private function login(): void {
        $this->actingAs(User::create(['id' => 'version-designer', 'name' => 'Designer',
            'email' => 'version@example.test', 'role' => 'Designer', 'status' => 'Active']), 'web');
    }

    private function input(string $customer, string $partNo, string $type = 'converting', string $route = 'by_design'): array {
        return ['entryType' => 'new', 'preparationType' => $type, 'convertingRoute' => $route,
            'mainData' => ['custName' => $customer, 'partNo' => $partNo, 'component' => 'Carton',
                'boardQua' => 'Ivory', 'remark' => 'Original design']];
    }

    private function version(array $source, string $key, array $changes = []): array {
        return [...$this->input($source['customer'], $source['mainData']['partNo'],
            $source['workflow']['preparationType'] ?? 'converting',
            $source['workflow']['preparationType'] === 'offset' ? '' : ($source['workflow']['convertingRoute'] ?? 'by_design')),
            'entryType' => 'version_up', 'previousProjectCode' => $source['no'], 'requestKey' => $key,
            ...$changes];
    }

    public function test_completed_reference_creates_new_lineage_without_copying_drawing_or_changing_source(): void {
        Storage::fake('private');
        $this->login();
        $source = $this->post('/api/v1/projects', ['payload' => json_encode($this->input('Archive Customer', 'P-001')),
            'designFile' => UploadedFile::fake()->createWithContent('reference.pdf', '%PDF-1.7 source')])->assertCreated()->json('data.project');
        DB::table('project_workflows')->where('project_id', $source['id'])->update(['stage' => 'completed', 'current_status' => 'completed']);
        $before = DB::table('process_history')->where('project_id', $source['id'])->count();
        $values = $this->version($source, '33d54891-90ac-4f18-8df5-831e36cb63f0');
        $values['mainData']['remark'] = 'Revised design';
        $created = $this->postJson('/api/v1/projects', $values)->assertCreated()->json('data.project');
        $this->assertNotSame($source['id'], $created['id']);
        $this->assertNotSame($source['no'], $created['no']);
        $this->assertSame($source['id'], $created['sourceProjectId']);
        $this->assertSame($source['no'], $created['lineage']['rootProjectNo']);
        $this->assertSame(1, $created['lineage']['versionNumber']);
        $this->assertSame('Version Up', $created['process']);
        $this->assertSame('Version Up', $created['status']);
        $this->assertSame('order', $created['stage']);
        $this->assertSame('Revised design', $created['mainData']['remark']);
        $this->assertNull($created['workflow']['drawingAssetId']);
        $this->assertFalse($created['workflow']['drawingAvailable']);
        $this->assertSame([], $created['toolingOrders']);
        $this->assertSame([], $created['rubberOrders']);
        $this->assertSame([], $created['materialRequests']);
        $this->assertSame([], $created['offsetSpks']);
        $this->assertSame($before, DB::table('process_history')->where('project_id', $source['id'])->count());
        $this->get('/api/v1/projects/'.$source['id'].'/drawing')->assertOk();
        $replayed = $this->postJson('/api/v1/projects', $values)->assertCreated()->json('data.project');
        $this->assertSame($created['id'], $replayed['id']);
        $this->assertSame(2, DB::table('projects')->count());
        $this->postJson('/api/v1/projects', [...$values, 'mainData' => [...$values['mainData'], 'remark' => 'Changed request']])->assertStatus(409);
        $prepared = $this->postJson('/api/v1/projects/'.$created['id'].'/actions', [
            'action' => 'preparation', 'lockVersion' => 0,
            'values' => ['route' => 'by_design', 'materialRequested' => true],
        ])->assertOk()->json('data.project');
        $this->assertSame('design-progress', $prepared['stage']);
        $this->assertTrue($prepared['workflow']['materialRequested']);
        $this->assertSame([], $prepared['workflow']['preparationOrders']);
        $this->assertFalse($prepared['workflow']['drawingAvailable']);
        $this->assertSame(0, DB::table('requirements')->where('project_id', $created['id'])->count());
    }

    public function test_invalid_draft_cancelled_and_mismatched_references_are_rejected(): void {
        $this->login();
        $active = $this->postJson('/api/v1/projects', $this->input('Customer', 'P-002'))->assertCreated()->json('data.project');
        $draft = $this->postJson('/api/v1/projects', [...$this->input('Draft', ''), 'saveMode' => 'draft'])->assertCreated()->json('data.project');
        $key = '7821252d-2730-47e2-b50e-b61537082f17';
        $this->postJson('/api/v1/projects', $this->version($draft, $key))->assertStatus(422);
        $this->postJson('/api/v1/projects', $this->version($active, $key, ['previousProjectCode' => 'UNKNOWN']))->assertStatus(422);
        $badIdentity = $this->version($active, $key);
        $badIdentity['mainData']['partNo'] = 'OTHER';
        $this->postJson('/api/v1/projects', $badIdentity)->assertStatus(422);
        $this->postJson('/api/v1/projects', $this->version($active, $key, ['preparationType' => 'offset', 'convertingRoute' => '']))->assertStatus(422);
        DB::table('project_workflows')->where('project_id', $active['id'])->update(['current_status' => 'cancelled']);
        $this->postJson('/api/v1/projects', $this->version($active, $key))->assertStatus(422);
        $this->assertSame(2, DB::table('projects')->count());
    }

    public function test_production_version_seeds_fresh_editable_required_preparations_once(): void {
        $this->login();
        $source = $this->postJson('/api/v1/projects', $this->input('Production', 'P-003', 'converting', 'by_production'))
            ->assertCreated()->json('data.project');
        $detail = fn (string $kind) => ['requirementType' => "$kind old specification", 'status' => 'ordered',
            'requestedBy' => 'Designer', 'supplier' => 'Vendor', 'orderDate' => '2027-01-02', 'expectedDate' => '2027-01-05',
            'arrivalDate' => '', 'invoiceNumber' => '', 'price' => '', 'remark' => 'Old remark'];
        $this->postJson('/api/v1/projects/'.$source['id'].'/actions', ['action' => 'preparation', 'lockVersion' => 0,
            'values' => ['route' => 'by_production', 'materialRequested' => true, 'preparationOrders' => ['tooling', 'rubber'],
                'toolingRequirement' => $detail('Tooling'), 'rubberRequirement' => $detail('Rubber')]])->assertOk();
        DB::table('requirements')->where('project_id', $source['id'])->update([
            'status' => 'received', 'continued' => true, 'arrival_date' => '2027-01-05',
        ]);
        DB::table('project_workflows')->where('project_id', $source['id'])->update([
            'tooling_ready' => true, 'rubber_ready' => true, 'material_ready' => true,
        ]);
        $version = $this->postJson('/api/v1/projects', $this->version($source, '1c442f25-b2b2-40d7-ad3c-f2a012cfebc2'))
            ->assertCreated()->json('data.project');
        $id = $version['id'];
        $this->assertSame(['tooling', 'rubber'], $version['workflow']['preparationOrders']);
        $this->assertTrue($version['workflow']['materialRequested']);
        $this->assertSame('Version Up', $version['status']);
        $this->assertSame(2, DB::table('project_preparation_selections')->where('project_id', $id)->count());
        $this->assertSame(2, DB::table('requirements')->where('project_id', $id)->count());
        foreach (['tooling', 'rubber'] as $kind) {
            $record = DB::table('requirements')->where('project_id', $id)->where('kind', $kind)->first();
            $this->assertSame(ucfirst($kind).' old specification', $record->requirement_type);
            $this->assertSame('ordered', $record->status);
            $this->assertSame('Vendor', $record->supplier);
            $this->assertNull($record->order_date);
            $this->assertNull($record->arrival_date);
            $this->assertFalse((bool) $record->continued);
        }
        $this->assertFalse($version['workflow']['toolingReady']);
        $this->assertFalse($version['workflow']['rubberReady']);
        $this->assertFalse($version['workflow']['materialReady']);
        $this->assertSame([], $version['materialRequests']);
        $this->postJson('/api/v1/projects/'.$id.'/actions', ['action' => 'preparation', 'lockVersion' => 0,
            'values' => ['route' => 'by_design', 'materialRequested' => false]])->assertStatus(422);
        $this->postJson('/api/v1/projects/'.$id.'/actions', ['action' => 'preparation', 'lockVersion' => 0,
            'values' => ['route' => 'by_production', 'materialRequested' => true]])->assertOk();
        $this->assertSame(2, DB::table('project_preparation_selections')->where('project_id', $id)->count());
        $this->assertSame(2, DB::table('requirements')->where('project_id', $id)->count());
        $updated = $this->postJson('/api/v1/projects/'.$id.'/actions', ['action' => 'incoming_requirement_update', 'lockVersion' => 1,
            'values' => ['kind' => 'tooling', 'detail' => $detail('Tooling new')]])->assertOk()->json('data.project');
        $this->assertSame('Tooling new old specification', $updated['toolingOrders'][0]['requirementType']);
        $this->assertSame(2, DB::table('requirements')->where('project_id', $id)->count());
        $this->assertFalse($updated['workflow']['drawingAvailable']);
    }

    public function test_offset_version_starts_at_prepress_without_inheriting_spk_or_completion(): void {
        $this->login();
        $source = $this->postJson('/api/v1/projects', $this->input('Offset', 'P-004', 'offset', ''))
            ->assertCreated()->json('data.project');
        $version = $this->postJson('/api/v1/projects', $this->version($source, '862a42b8-a176-43ae-93b0-7afc16350b4e'))
            ->assertCreated()->json('data.project');
        $this->assertSame('offset-prepress', $version['stage']);
        $this->assertSame('Prepress', $version['process']);
        $this->assertSame('Waiting for Prepress', $version['status']);
        $this->assertSame([], $version['offsetSpks']);
        $this->assertFalse($version['workflow']['drawingAvailable']);
        $this->assertSame(0, DB::table('offset_spks')->where('project_id', $version['id'])->count());
        $this->assertSame(1, DB::table('process_history')->where('project_id', $version['id'])->where('process', 'Prepress')->count());
    }
}
