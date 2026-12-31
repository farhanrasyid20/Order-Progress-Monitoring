<?php

namespace App\Providers;

use App\Models\User;
use App\Support\RolePermissions;
use Illuminate\Support\Facades\Gate;

use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        foreach (['users.manage', 'board_types.manage', 'drawing.update', 'fa.manage', 'sample.upload', 'revision.request', 'closing.manage', 'issues.manage', 'projects.create', 'projects.read', 'requirements.manage'] as $ability) {
            Gate::define($ability, fn (User $user) => $user->status === 'Active' && RolePermissions::allows($user->role, $ability));
        }
    }
}
