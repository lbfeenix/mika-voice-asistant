@echo off
setlocal
cd /d "%~dp0"
if not exist ".local\xtts-venv\Scripts\python.exe" (
  echo Run setup_xtts.cmd first.
  pause
  exit /b 1
)
".local\xtts-venv\Scripts\python.exe" scripts\xtts_lab.py --open %*
if errorlevel 1 goto fail
exit /b 0
:fail
echo The listening test failed. See the error above.
pause
exit /b 1
