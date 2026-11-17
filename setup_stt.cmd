@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" goto missing
".venv\Scripts\python.exe" -m scripts.install_stt_runtime
if errorlevel 1 goto fail
echo Speech recognition installation complete. Restart Mika.
pause
exit /b 0
:missing
echo Run setup.cmd before installing speech recognition.
:fail
echo Installation failed. Please copy the error message.
pause
exit /b 1
