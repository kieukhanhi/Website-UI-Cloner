@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js first. & pause & exit /b 1)
if not exist node_modules\playwright\package.json (echo Run INSTALL.bat first. & pause & exit /b 1)
echo Open http://127.0.0.1:4177 in your browser. Press Ctrl+C to stop.
call npm start
pause
