@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Python environment missing. Run setup.cmd first.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" -m mika.server --open
pause
