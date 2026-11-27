@echo off
setlocal
cd /d "%~dp0"
py -3.12 --version >nul 2>nul
if errorlevel 1 goto try311
py -3.12 scripts\start_gateway.py %*
goto done
:try311
py -3.11 --version >nul 2>nul
if errorlevel 1 goto usepython
py -3.11 scripts\start_gateway.py %*
goto done
:usepython
python scripts\start_gateway.py %*
:done
if errorlevel 1 pause
