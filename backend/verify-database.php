<?php
require __DIR__.'/vendor/autoload.php';
$app = require __DIR__.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$connection = config('database.connections.mysql');
$actual = Illuminate\Support\Facades\DB::selectOne('SELECT CURRENT_USER() account, DATABASE() db, @@datadir datadir');
echo json_encode(['configured_database' => $connection['database'], 'configured_user' => $connection['username'], 'actual' => $actual], JSON_PRETTY_PRINT), PHP_EOL;
if (in_array('--check-ddl-denied', $argv, true)) {
    if (! in_array($connection['username'], ['cots_app', 'cots_test'], true)) throw new RuntimeException('DDL check requires a runtime account');
    try {
        Illuminate\Support\Facades\DB::statement('CREATE TABLE _cots_permission_probe (id INT)');
        throw new RuntimeException('Runtime DDL unexpectedly succeeded; remove probe with migrator');
    } catch (Illuminate\Database\QueryException $exception) {
        if (! str_contains($exception->getMessage(), '1142')) throw $exception;
        echo "Runtime DDL denied as expected.\n";
    }
}
if (in_array('--cleanup-failed-audit', $argv, true)) {
    if (! in_array($connection['username'], ['cots_migrator', 'cots_test_migrator'], true)) throw new RuntimeException('Migrator required');
    if (! in_array($connection['database'], ['cots_development', 'cots_testing'], true)) throw new RuntimeException('Unexpected schema');
    if (Illuminate\Support\Facades\DB::table('audit_events')->count() !== 0) throw new RuntimeException('Audit table is not empty');
    if (Illuminate\Support\Facades\DB::table('migrations')->where('migration', '2026_12_27_000003_create_audit_events_table')->exists()) throw new RuntimeException('Migration is recorded');
    Illuminate\Support\Facades\DB::statement('DROP TABLE audit_events');
    echo "Empty incomplete audit table removed.\n";
}
