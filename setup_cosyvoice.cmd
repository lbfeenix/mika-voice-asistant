@echo off
setlocal
cd /d "%~dp0"
python scripts\install_cosyvoice_runtime.py
if errorlevel 1 exit /b 1
