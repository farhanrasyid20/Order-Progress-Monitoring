<?php
// Read-only check before running a migration or MySQL integration suite.
require dirname(__DIR__).'/vendor/autoload.php';
$environment = $argv[1] ?? '';
if (! in_array($environment, ['runtime','testing','migration.testing','migration'], true)) exit(2);
if ($environment !== 'runtime') {
    putenv('APP_ENV='.$environment);
    $_ENV['APP_ENV'] = $environment;
    $_SERVER['APP_ENV'] = $environment;
}
$app = require dirname(__DIR__).'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$identity = Illuminate\Support\Facades\DB::selectOne('SELECT CURRENT_USER() AS account, DATABASE() AS schema_name, @@datadir AS datadir, @@version AS version');
$grants = Illuminate\Support\Facades\DB::select('SHOW GRANTS');
$grantText = implode(' ', array_map(fn ($row) => implode(' ', (array) $row), $grants));
$result = [
    'environment' => $environment,
    'account' => $identity->account,
    'schema' => $identity->schema_name,
    'datadir' => $identity->datadir,
    'version' => $identity->version,
    'ddl_grant' => (bool) preg_match('/\b(?:ALL PRIVILEGES|CREATE|ALTER|DROP)\b/i', $grantText),
];
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES).PHP_EOL;
if (! str_contains(strtolower($result['datadir']), 'laragon')) exit(3);
if ($environment === 'migration.testing' && ($result['schema'] !== 'cots_testing' || ! $result['ddl_grant'])) exit(4);
if ($environment === 'testing' && ($result['schema'] !== 'cots_testing' || $result['ddl_grant'])) exit(5);
if ($environment === 'migration' && ($result['schema'] !== 'cots_development' || ! $result['ddl_grant'])) exit(6);
if ($environment === 'runtime' && ($result['schema'] !== 'cots_development' || $result['ddl_grant'])) exit(7);
