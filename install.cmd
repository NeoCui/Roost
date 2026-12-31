@echo off
title Put Roost online
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Roost needs Node.js, a free tool. Its download page opens now.
  echo Install it with the standard options, then double-click install.cmd again.
  start "" https://nodejs.org/en/download
  echo.
  pause
  exit /b 1
)

node install.mjs
echo.
pause
