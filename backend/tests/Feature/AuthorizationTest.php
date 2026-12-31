<?php
namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Tests\TestCase;

class AuthorizationTest extends TestCase
{
    use RefreshDatabase;

    public function test_existing_role_matrix_is_enforced_by_backend_gates(): void
    {
        $expected = [
            'Superadmin' => [true, true, true, true, true, true, true],
            'Designer' => [false, false, true, false, true, true, false],
            'QC' => [false, false, false, true, false, true, true],
            'Intern' => [false, false, false, false, false, false, false],
        ];
        $abilities = ['users.manage', 'board_types.manage', 'drawing.update', 'fa.manage', 'sample.upload', 'revision.request', 'closing.manage'];
        foreach ($expected as $role => $permissions) {
            $user = User::create(['id' => $role, 'name' => $role, 'email' => strtolower($role).'@example.test', 'role' => $role, 'status' => 'Active']);
            foreach ($abilities as $index => $ability) {
                $this->assertSame($permissions[$index], Gate::forUser($user)->allows($ability), "$role $ability");
            }
        }
    }
}
