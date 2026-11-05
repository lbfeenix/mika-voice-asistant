@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" python -m venv .venv
if errorlevel 1 goto fail
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto fail
".venv\Scripts\python.exe" -m piper.download_voices --download-dir models/piper cs_CZ-jirka-medium cs_CZ-kasandra-medium
if errorlevel 1 goto fail
echo Instalace dokoncena. Spustete start.cmd.
pause
exit /b 0
:fail
echo Instalace se nezdarila. Zkopirujte prosim chybovou zpravu.
pause
exit /b 1
