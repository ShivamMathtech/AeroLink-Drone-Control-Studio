@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto usepython
py -3 scripts\serve.py
if errorlevel 1 pause
exit /b
:usepython
python scripts\serve.py
if errorlevel 1 pause
