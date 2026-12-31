$ErrorActionPreference = 'Stop'
$php = 'C:\laragon\bin\php\php-8.3.38-Win32-vs16-x64\php.exe'
$base = 'http://localhost:8011'
$jar = Join-Path (Resolve-Path '.').Path 'storage\app\http-probe-cookies.txt'
$env:APP_ENV = 'testing'
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$env:PROBE_PASSWORD = ([BitConverter]::ToString($bytes)).Replace('-', '')
try {
    & $php tests/http_probe_user.php create
    if ($LASTEXITCODE -ne 0) { throw 'Probe creation failed' }
    $noCsrf = & curl.exe -s -o NUL -w '%{http_code}' -H 'Origin: http://localhost:3000' -H 'Accept: application/json' -H 'Content-Type: application/json' -d '{}' "$base/api/v1/auth/login"
    Write-Output "POST without CSRF: $noCsrf"
    & curl.exe -s -o NUL -c $jar -b $jar -H 'Origin: http://localhost:3000' "$base/sanctum/csrf-cookie"
    $line = Get-Content $jar | Where-Object { $_ -match '\sXSRF-TOKEN\s' } | Select-Object -Last 1
    if (-not $line) { throw 'No XSRF cookie' }
    $token = [Uri]::UnescapeDataString(($line -split '\s+')[-1])
    $payload = @{ identity = 'http-probe@example.test'; password = $env:PROBE_PASSWORD; remember = $true } | ConvertTo-Json -Compress
    $login = $payload | & curl.exe -s -o NUL -w '%{http_code}' -c $jar -b $jar -H 'Origin: http://localhost:3000' -H 'Accept: application/json' -H 'Content-Type: application/json' -H "X-XSRF-TOKEN: $token" --data-binary '@-' "$base/api/v1/auth/login"
    Write-Output "POST login with CSRF: $login"
    $current = & curl.exe -s -o NUL -w '%{http_code}' -c $jar -b $jar -H 'Origin: http://localhost:3000' -H 'Accept: application/json' "$base/api/v1/auth/me"
    Write-Output "GET current user: $current"
    & $php tests/http_probe_user.php remember
    & curl.exe -s -o NUL -c $jar -b $jar -H 'Origin: http://localhost:3000' "$base/sanctum/csrf-cookie"
    $line = Get-Content $jar | Where-Object { $_ -match '\sXSRF-TOKEN\s' } | Select-Object -Last 1
    $token = [Uri]::UnescapeDataString(($line -split '\s+')[-1])
    $logout = & curl.exe -s -o NUL -w '%{http_code}' -c $jar -b $jar -H 'Origin: http://localhost:3000' -H 'Accept: application/json' -H "X-XSRF-TOKEN: $token" -X POST "$base/api/v1/auth/logout"
    Write-Output "POST logout: $logout"
    $after = & curl.exe -s -o NUL -w '%{http_code}' -c $jar -b $jar -H 'Origin: http://localhost:3000' -H 'Accept: application/json' "$base/api/v1/auth/me"
    Write-Output "GET current user after logout: $after"
    if (@($noCsrf, $login, $current, $logout, $after) -join ',' -ne '419,200,200,200,401') { throw 'HTTP gate failed' }
    & curl.exe -s -o NUL -c $jar -b $jar -H 'Origin: http://localhost:3000' "$base/sanctum/csrf-cookie"
    $line = Get-Content $jar | Where-Object { $_ -match '\sXSRF-TOKEN\s' } | Select-Object -Last 1
    $token = [Uri]::UnescapeDataString(($line -split '\s+')[-1])
    $payload = @{ identity = 'http-designer@example.test'; password = $env:PROBE_PASSWORD; remember = $false } | ConvertTo-Json -Compress
    $designerLogin = $payload | & curl.exe -s -o NUL -w '%{http_code}' -c $jar -b $jar -H 'Origin: http://localhost:3000' -H 'Accept: application/json' -H 'Content-Type: application/json' -H "X-XSRF-TOKEN: $token" --data-binary '@-' "$base/api/v1/auth/login"
    $forbidden = & curl.exe -s -o NUL -w '%{http_code}' -c $jar -b $jar -H 'Origin: http://localhost:3000' -H 'Accept: application/json' "$base/api/v1/users"
    Write-Output "Designer login: $designerLogin; GET users: $forbidden"
    if (@($designerLogin, $forbidden) -join ',' -ne '200,403') { throw 'Authorization gate failed' }
} finally {
    & $php tests/http_probe_user.php cleanup
    Remove-Item -LiteralPath $jar -ErrorAction SilentlyContinue
    Remove-Item Env:PROBE_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:APP_ENV -ErrorAction SilentlyContinue
}
