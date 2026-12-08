@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22 or newer first. & pause & exit /b 1)
call npm install --no-audit --no-fund
if errorlevel 1 goto fail
call npm run install:browser
if errorlevel 1 goto fail
echo Installation completed. Run START.bat.
pause
exit /b 0
:fail
echo Installation failed. See errors above.
pause
exit /b 1
