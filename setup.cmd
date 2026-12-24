@echo off
cd /d "%~dp0"
call python.cmd -m pip install --upgrade --target .deps --only-binary=:all: --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto failure
call python.cmd environment.py
call python.cmd -m unittest
if errorlevel 1 goto failure
exit /b 0
:failure
pause
exit /b 1
