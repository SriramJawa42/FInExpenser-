@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing packages. This takes a minute the first time...
  call npm install
  if errorlevel 1 (
    echo Install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)
echo.
echo ============================================================
echo  Your PC address on this network (look for IPv4):
ipconfig | findstr /c:"IPv4"
echo.
echo  On your phone (same Wi-Fi) open:  https://YOUR-IPV4:5173
echo  The first time, accept the certificate warning
echo  (Advanced, then Proceed). Sign in: admin / Admin@123
echo  Keep this window open. Press Ctrl+C to stop.
echo ============================================================
echo.
call npm run dev:phone
pause
