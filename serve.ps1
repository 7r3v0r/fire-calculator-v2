# FIRE Calculator dev server (PowerShell).
# Superseded by the Node server, which persists your data and caches API calls.
# This starts it on a fixed port so your saved data always lives at the
# same address (http://localhost:8137) and never appears to "disappear".
# Requires Node.js (free, from https://nodejs.org).

$server = Join-Path $PSScriptRoot 'server.js'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host ''
    Write-Host '  Node.js is not installed, or not on your PATH.' -ForegroundColor Yellow
    Write-Host '  Install it from https://nodejs.org/ then run this again.'
    Write-Host ''
    Read-Host 'Press Enter to exit'
    exit 1
}

Write-Host 'Starting the FIRE App server...' -ForegroundColor Green
& node $server
