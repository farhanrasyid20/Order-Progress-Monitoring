@echo off
setlocal
if /I "%~1"=="testing" (
  set "APP_ENV=testing"
  set "SESSION_DRIVER=file"
)
set "COTS_LARAGON_PHP=C:\laragon\bin\php\php-8.3.38-Win32-vs16-x64\php.exe"
if not exist "%COTS_LARAGON_PHP%" (
  echo Laragon PHP was not found at %COTS_LARAGON_PHP%.
  exit /b 1
)
"%COTS_LARAGON_PHP%" -r "exit(extension_loaded('zip') ? 0 : 1);"
if errorlevel 1 (
  echo The Laragon PHP ZIP extension could not be loaded.
  exit /b 1
)
pushd "%~dp0..\public"
"%COTS_LARAGON_PHP%" -S localhost:8000 ..\vendor\laravel\framework\src\Illuminate\Foundation\resources\server.php
set "COTS_SERVER_EXIT=%ERRORLEVEL%"
popd
exit /b %COTS_SERVER_EXIT%
