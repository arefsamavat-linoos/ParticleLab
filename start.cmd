@echo off
rem description: [logic] Opens Particle Lab in the default browser and starts the server when needed.
cd /d "%~dp0"
powershell -NoProfile -Command "try { $r = Invoke-RestMethod http://127.0.0.1:8766/api/health -TimeoutSec 2; if ($r.ok) { exit 0 } } catch {}; exit 1" >nul 2>&1
if not errorlevel 1 (
  start "" http://127.0.0.1:8766
  exit /b 0
)
if not exist .venv\Scripts\python.exe (
  echo Run npm run setup first.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" server.py --open
pause
