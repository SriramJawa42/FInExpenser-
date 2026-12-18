@echo off
setlocal
cd /d "%~dp0"
set REPO=https://github.com/SriramJawa42/FInExpenser-.git
set WORK=%TEMP%\finexpenser-publish
where git >nul 2>nul
if errorlevel 1 (
  echo Git is not installed. Get it from https://git-scm.com/download/win then run this file again.
  pause
  exit /b 1
)
echo Cloning %REPO% ...
if exist "%WORK%" rmdir /s /q "%WORK%"
git clone %REPO% "%WORK%"
if errorlevel 1 (
  echo Clone failed. Check the address and sign in to GitHub when asked.
  pause
  exit /b 1
)
echo Replacing repository contents with this project...
pushd "%WORK%"
for /f "delims=" %%i in ('dir /b /a') do (
  if /i not "%%i"==".git" (
    rd /s /q "%%i" 2>nul
    del /f /q "%%i" 2>nul
  )
)
popd
robocopy "%~dp0." "%WORK%" /E /XD .git node_modules dist android /XF *.zip >nul
pushd "%WORK%"
git config user.email >nul 2>nul || git config user.email "user@example.com"
git config user.name >nul 2>nul || git config user.name "SpendSense User"
git add -A
git status --short | findstr /i "src/main.jsx" >nul
git commit -m "SpendSense update"
git push -u origin HEAD:main
if errorlevel 1 (
  echo Push failed. Read the message above.
  popd
  pause
  exit /b 1
)
popd
echo.
echo Done. Open your repository on GitHub and check you can see the folders: src, public, scripts, .github
pause
