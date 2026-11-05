@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Chybi prostredi Python. Spustete nejprve setup.cmd.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" server.py --open
pause
