@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22 or newer first. & pause & exit /b 1)
if not exist node_modules\archiver\package.json (echo Run INSTALL.bat first. & pause & exit /b 1)
node src/pack-cli.js %*
set CODE=%ERRORLEVEL%
pause
exit /b %CODE%
