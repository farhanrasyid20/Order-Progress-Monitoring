<?php

use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use App\Models\FileAsset;

Artisan::command('user:bootstrap-superadmin {email} {name}', function (string $email, string $name) {
    $email = mb_strtolower(trim($email));
    $name = trim($name);
    if (! filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254 || $name === '' || strlen($name) > 160) {
        $this->error('Valid email and name are required.');
        return 1;
    }
    if (User::where('role', 'Superadmin')->exists()) {
        $this->error('A Superadmin already exists. Bootstrap is disabled.');
        return 1;
    }
    $password = $this->secret('New Superadmin password');
    if (! is_string($password) || strlen($password) < 12) {
        $this->error('Password must be at least 12 characters.');
        return 1;
    }
    \Illuminate\Support\Facades\DB::transaction(function () use ($email, $name, $password) {
        $user = User::create(['id' => (string) Str::uuid(), 'name' => $name, 'email' => $email, 'role' => 'Superadmin', 'status' => 'Active', 'password_hash' => Hash::make($password)]);
        \Illuminate\Support\Facades\DB::table('audit_events')->insert([
            'entity_type' => 'user', 'entity_id' => $user->id, 'action' => 'bootstrap_superadmin',
            'actor_name' => 'System CLI', 'occurred_at' => now(), 'request_correlation_id' => (string) Str::uuid(),
        ]);
    });
    $this->info('Superadmin created.');
    return 0;
})->purpose('Interactively bootstrap the first Superadmin');

Artisan::command('user:set-password {id}', function (string $id) {
    $user = User::find($id);
    if (! $user) { $this->error('User not found.'); return 1; }
    $password = $this->secret('New password');
    if (! is_string($password) || strlen($password) < 12) { $this->error('Password must be at least 12 characters.'); return 1; }
    \Illuminate\Support\Facades\DB::transaction(function () use ($user, $password) {
        $user->forceFill(['password_hash' => Hash::make($password), 'must_change_password' => true,
            'remember_token' => null, 'session_version' => $user->session_version + 1])->save();
        \Illuminate\Support\Facades\DB::table('audit_events')->insert([
            'entity_type' => 'user', 'entity_id' => $user->id, 'action' => 'password_set',
            'actor_name' => 'System CLI', 'occurred_at' => now(), 'request_correlation_id' => (string) Str::uuid(),
        ]);
    });
    $this->info('Password updated.');
    return 0;
})->purpose('Interactively activate or reset a user password');

use Illuminate\Foundation\Inspiring;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('attachments:prune-orphans {--apply}', function () {
    $lock = Cache::lock('cots-attachment-orphan-cleanup', 120);
    if (! $lock->get()) { $this->error('Attachment inventory is already running.'); return 1; }
    try {
        $disk = Storage::disk('private');
        $cutoff = now()->subHours(48)->timestamp;
        $candidates = [];
        foreach (['.staging','drawings','fa','sample'] as $directory) {
            foreach ($disk->allFiles($directory) as $key) {
                if (! preg_match('~^(?:\.staging|drawings|fa|sample)/[0-9a-f-]{36}$~i', $key)) continue;
                if ($disk->lastModified($key) >= $cutoff || FileAsset::where('storage_disk', 'private')->where('storage_key', $key)->exists()) continue;
                $candidates[] = $key;
            }
        }
        $deleted = 0;
        if ($this->option('apply')) foreach ($candidates as $key) {
            if (! $disk->exists($key) || $disk->lastModified($key) >= $cutoff ||
                FileAsset::where('storage_disk', 'private')->where('storage_key', $key)->exists()) continue;
            if ($disk->delete($key)) $deleted++;
        }
        $this->info(count($candidates).' unregistered files older than 48 hours; '.($this->option('apply') ? "$deleted deleted." : 'dry run, none deleted.'));
        return 0;
    } finally { $lock->release(); }
})->purpose('Inspect or safely prune old unregistered private attachment files');

Artisan::command('legacy:reconcile {path} {--apply} {--sha256=} {--development-approved} {--include-session-issues} {--report=}', function (
    \App\Services\LegacyBackupReader $reader, \App\Services\LegacyMigrationService $inspector, \App\Services\LegacyImportWriter $writer
) {
    $identity = \Illuminate\Support\Facades\DB::selectOne('SELECT DATABASE() AS db, CURRENT_USER() AS account, @@datadir AS datadir');
    if (! $identity || ! in_array($identity->db, ['cots_testing','cots_development'], true) ||
        ! str_contains(strtolower(str_replace('/', '\\', $identity->datadir)), '\\laragon\\data\\') ||
        ($identity->db === 'cots_testing' && $identity->account !== 'cots_test@127.0.0.1') ||
        ($identity->db === 'cots_development' && $identity->account !== 'cots_app@127.0.0.1')) {
        $this->error('Refusing import: unexpected schema, runtime account, or non-Laragon datadir.'); return 1;
    }
    try { $data = $reader->read($this->argument('path')); }
    catch (\Throwable $error) {
        $this->error('Backup rejected: '.$error->getMessage());
        return 2;
    }
    $plan = $inspector->inspect($data, (bool) $this->option('include-session-issues'));
    $plan['target'] = ['schema' => $identity->db, 'account' => $identity->account, 'datadir' => $identity->datadir];
    $plan['mode'] = $this->option('apply') ? 'import' : 'dry_run';
    if ($this->option('apply')) {
        if (! hash_equals($data['sha256'], strtolower((string) $this->option('sha256')))) {
            $plan['errors'][] = 'Apply requires --sha256 matching the exact backup file.';
        } elseif ($identity->db === 'cots_development' && ! $this->option('development-approved')) {
            $plan['errors'][] = 'Development import requires --development-approved after explicit review.';
        } elseif ($plan['summary']['blockingErrors'] === 0) {
            try {
                $plan['importResult'] = $writer->apply($data, $plan, (bool) $this->option('include-session-issues'));
            } catch (\Throwable $error) {
                $plan['errors'][] = 'Import stopped: '.$error->getMessage();
            }
        }
    }
    $directory = storage_path('app/migration-reports');
    \Illuminate\Support\Facades\File::ensureDirectoryExists($directory);
    $reportPath = $this->option('report') ?: $directory.'/'.now()->format('Ymd-His-u').'-'.substr($data['sha256'], 0, 12).'.json';
    \Illuminate\Support\Facades\File::put($reportPath, json_encode($plan, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    $this->line(json_encode(['mode' => $plan['mode'], 'schema' => $identity->db, 'sourceSha256' => $data['sha256'],
        'summary' => $plan['summary'], 'importResult' => $plan['importResult'] ?? null, 'report' => $reportPath]));
    return $plan['summary']['blockingErrors'] || $plan['errors'] || ($plan['importResult']['errors'] ?? []) ? 2 : 0;
})->purpose('Dry-run or explicitly import a read-only COTS browser backup');
