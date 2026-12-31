<?php

// Read-only verification for the Bulk Import Draft migration.
$environment = $argv[1] ?? '';
if (! in_array($environment, ['testing', 'runtime'], true)) exit(2);
if ($environment === 'testing') {
    putenv('APP_ENV=testing');
    $_ENV['APP_ENV'] = 'testing';
    $_SERVER['APP_ENV'] = 'testing';
}
require dirname(__DIR__).'/vendor/autoload.php';
$app = require dirname(__DIR__).'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$db = Illuminate\Support\Facades\DB::connection();
$identity = $db->selectOne('SELECT CURRENT_USER() AS account, DATABASE() AS schema_name, @@datadir AS datadir');
if (! str_contains(strtolower($identity->datadir), 'laragon')) exit(3);
if ($identity->schema_name !== ($environment === 'testing' ? 'cots_testing' : 'cots_development')) exit(4);
$counts = $db->selectOne('SELECT COUNT(*) AS total, SUM(preparation_type IS NULL) AS unassigned, SUM(preparation_type IS NULL AND current_status <> ?) AS invalid_unassigned FROM project_workflows', ['draft']);
$column = $db->selectOne("SELECT IS_NULLABLE AS nullable, COLUMN_TYPE AS column_type, CHARACTER_SET_NAME AS charset_name, COLLATION_NAME AS collation_name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project_workflows' AND COLUMN_NAME = 'preparation_type'");
echo json_encode(['schema' => $identity->schema_name, 'account' => $identity->account, 'rows' => $counts, 'column' => $column], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES).PHP_EOL;
if ((int) $counts->invalid_unassigned !== 0) exit(5);
