@echo off
:: FIRE Calculator launcher for Windows.
:: Double-click to run. Starts the local server (data + API cache) and opens
:: the app in your browser at http://localhost:8137.
:: Requires Node.js (free, from https://nodejs.org).

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js is not installed, or not on your PATH.
  echo   Install it from https://nodejs.org/ then double-click this file again.
  echo.
  pause
  exit /b 1
)

echo Starting the FIRE App server...
node "%~dp0..\server.js"
echo.
echo Server stopped.
pause
