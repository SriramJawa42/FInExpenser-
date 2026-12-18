@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js LTS from https://nodejs.org first, then run this file again.
  pause
  exit /b 1
)
echo.
echo This uploads THIS folder to Vercel (no GitHub needed) and prints an https address for your phone.
echo A browser window opens the first time so you can sign in to Vercel.
echo.
echo Answer the questions like this:
echo   Set up and deploy?                  Y
echo   Which scope?                        your account
echo   Link to existing project?           N
echo   Project name?                       spendsense
echo   Directory where code is located?    ./   (just press Enter)
echo   Modify settings?                    N
echo.
call npx --yes vercel@latest --prod
echo.
echo Open the "Production" https address above on your phone.
pause
