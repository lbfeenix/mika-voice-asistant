@echo off
setlocal
cd /d "%~dp0"
python scripts\install_xtts_runtime.py
if errorlevel 1 goto fail
echo XTTS-v2 is licensed for non-commercial use. See README.md for the license link.
".local\xtts-venv\Scripts\python.exe" scripts\xtts_lab.py --download
if errorlevel 1 goto fail
echo Installation complete. Run test_xtts.cmd to generate the listening comparison.
pause
exit /b 0
:fail
echo XTTS installation failed. Mika's main environment was not changed.
pause
exit /b 1
