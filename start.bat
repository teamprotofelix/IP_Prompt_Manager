@echo off
setlocal
cd /d "%~dp0"

echo ========================================
echo  Teuksil-PromptManager
echo  Web UI:  http://localhost:3012
echo  API:     http://localhost:5174
echo ========================================
echo.
echo  External PC access (same LAN):
echo    http://^<THIS_PC_IP^>:3012
echo  Example: http://192.168.0.10:3012
echo.
echo  Note: Open Windows Firewall for TCP 3012
echo        (and 5174 only if calling API directly)
echo ========================================

where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: node not found. Install Node.js first.
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo ERROR: npm not found. Install Node.js first.
  pause
  exit /b 1
)

if not exist "node_modules\.bin\concurrently.cmd" (
  echo node_modules\.bin missing - running npm install...
  call npm install
  if errorlevel 1 (
    echo ERROR: npm install failed.
    pause
    exit /b 1
  )
)

REM Show this PC LAN IPv4 addresses for external access
echo.
echo  This PC IPv4 addresses:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /R /C:"IPv4"') do echo   %%a
echo.

call npm run dev
if errorlevel 1 (
  echo.
  echo ERROR: dev server failed to start.
)

echo.
pause
endlocal
