<?php
require dirname(__DIR__).'/vendor/autoload.php';
$app = require dirname(__DIR__).'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (config('database.connections.mysql.database') !== 'cots_testing') throw new RuntimeException('Testing schema required');
$id = 'http-session-probe';
if (($argv[1] ?? '') === 'create') {
    if (App\Models\User::find($id)) throw new RuntimeException('Probe already exists');
    $password = getenv('PROBE_PASSWORD');
    if (! is_string($password) || strlen($password) < 20) throw new RuntimeException('Missing probe password');
    App\Models\User::create(['id' => $id, 'name' => 'HTTP Probe', 'email' => 'http-probe@example.test', 'role' => 'Superadmin', 'status' => 'Active', 'password_hash' => Illuminate\Support\Facades\Hash::make($password)]);
    App\Models\User::create(['id' => 'http-designer-probe', 'name' => 'HTTP Designer', 'email' => 'http-designer@example.test', 'role' => 'Designer', 'status' => 'Active', 'password_hash' => Illuminate\Support\Facades\Hash::make($password)]);
    echo "Probe created.\n";
} elseif (($argv[1] ?? '') === 'cleanup') {
    App\Models\User::whereKey($id)->delete();
    App\Models\User::whereKey('http-designer-probe')->delete();
    echo "Probe removed.\n";
} elseif (($argv[1] ?? '') === 'remember') {
    echo App\Models\User::findOrFail($id)->remember_token ? "Remember token present.\n" : "Remember token absent.\n";
} else throw new RuntimeException('Choose create or cleanup');
