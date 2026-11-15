@echo off
setlocal
cd /d "%~dp0"
".venv\Scripts\python.exe" scripts\vocal_reaction_lab.py %*
if errorlevel 1 exit /b 1
