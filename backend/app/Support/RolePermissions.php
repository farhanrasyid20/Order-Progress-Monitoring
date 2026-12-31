<?php
namespace App\Support;

final class RolePermissions
{
    private const RULES = [
        'users.manage' => ['Superadmin'],
        'board_types.manage' => ['Superadmin'],
        'drawing.update' => ['Superadmin', 'Designer'],
        'fa.manage' => ['Superadmin', 'QC'],
        'sample.upload' => ['Superadmin', 'Designer'],
        'revision.request' => ['Superadmin', 'Designer', 'QC'],
        'closing.manage' => ['Superadmin', 'QC'],
        'issues.manage' => ['Superadmin'],
        'projects.create' => ['Superadmin', 'Designer'],
        'projects.read' => ['Superadmin', 'Designer', 'QC', 'Intern'],
        'requirements.manage' => ['Superadmin', 'Designer', 'Intern'],
    ];

    public static function allows(?string $role, string $ability): bool
    {
        return in_array($role, self::RULES[$ability] ?? [], true);
    }
}
