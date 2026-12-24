@echo off
setlocal
cd /d "%~dp0"
set "PYTHONUTF8=1"
set "PYTHONPATH=%CD%\.deps"
if defined WRO_PYTHON goto ready
for %%P in (".venv\Scripts\python.exe" "%USERPROFILE%\AppData\Local\Python\pythoncore-3.12-64\python.exe" "%LocalAppData%\Programs\Python\Python312\python.exe" "%LocalAppData%\Python\pythoncore-3.12-64\python.exe") do if exist "%%~fP" (
  set "WRO_PYTHON=%%~fP"
  goto ready
)
where py.exe >nul 2>nul && (py -3.12 %* & exit /b)
set "WRO_PYTHON=python.exe"
:ready
"%WRO_PYTHON%" %*
exit /b %errorlevel%

