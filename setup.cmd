@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "PY=%LOCALAPPDATA%\Python\pythoncore-3.12-64\python.exe"
if not exist "%PY%" set "PY=python.exe"
"%PY%" -m pip install --target .deps --only-binary=:all: --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto failure
set "PYTHONPATH=%CD%\.deps"
"%PY%" -m unittest
if errorlevel 1 goto failure
exit /b 0
:failure
pause
exit /b 1
