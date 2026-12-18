@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" python -m venv .venv
if errorlevel 1 goto fail
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto fail
".venv\Scripts\python.exe" -m piper_tts.download_voices --download-dir models/piper cs_CZ-kasandra-medium en_US-amy-medium
if errorlevel 1 goto fail
echo Installation complete. Run start.cmd.
pause
exit /b 0
:fail
echo Installation failed. Please copy the error message.
pause
exit /b 1
