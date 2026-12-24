@echo off
cd /d "%~dp0"
call python.cmd studio.py
if errorlevel 1 (
  echo Please run setup.cmd and check environment.cmd
  pause
)
