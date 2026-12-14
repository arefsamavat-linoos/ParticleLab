@echo off
rem description: [logic] Installs Particle Lab's Python and JavaScript dependencies on Windows.
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  py -3.12 -m venv .venv
  if errorlevel 1 (
    echo Could not create .venv. Check that Python 3.12 is available through the Windows py launcher.
    exit /b 1
  )
)
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 exit /b 1
call npm ci
exit /b %errorlevel%
