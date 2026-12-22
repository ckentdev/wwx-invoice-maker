@echo off
setlocal
cd /d "%~dp0"

echo Starting Invoice Maker...
echo.

start "Invoice Maker API" cmd /k "cd /d ""%~dp0"" && composer dev"
start "Invoice Maker Web" cmd /k "cd /d ""%~dp0web"" && npm run dev"

echo Waiting for the app at http://127.0.0.1:5174 ...
set /a tries=0

:wait
set /a tries+=1
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5174' -TimeoutSec 2; if ($r.StatusCode -ge 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 goto open
if %tries% geq 40 goto open
timeout /t 1 /nobreak >nul
goto wait

:open
start "" "http://127.0.0.1:5174"
echo Opened http://127.0.0.1:5174
echo Close the API and Web windows to stop the servers.
endlocal
