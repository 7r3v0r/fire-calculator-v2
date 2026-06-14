#!/usr/bin/env bash
# FIRE Calculator launcher for macOS / Linux.
# Starts the local server (data + API cache) and opens the app at
# http://localhost:8137. Requires Node.js (free, from https://nodejs.org).
#
# First time: make it executable with  chmod +x launch.sh  then run  ./launch.sh

cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Node.js is not installed, or not on your PATH."
  echo "  Install it from https://nodejs.org/ then run this again."
  echo
  exit 1
fi

echo "Starting the FIRE App server..."
exec node server.js
