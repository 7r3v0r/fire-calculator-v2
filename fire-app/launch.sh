#!/bin/bash
# FIRE Calculator Launcher
# Double-click or run: ./launch.sh

PORT=8000
DIR="$(cd "$(dirname "$0")" && pwd)"

# Check if port is already in use
if ss -tlnp 2>/dev/null | grep -q ":$PORT "; then
  echo "Port $PORT already in use. Trying 8080..."
  PORT=8080
  if ss -tlnp 2>/dev/null | grep -q ":$PORT "; then
    echo "Port $PORT also in use. Trying 9000..."
    PORT=9000
  fi
fi

# Start server in background
cd "$DIR"
python3 -m http.server "$PORT" &>/dev/null &
SERVER_PID=$!

echo "Starting FIRE Calculator on port $PORT..."
echo "Server PID: $SERVER_PID"

# Open loading screen in default browser
xdg-open "http://localhost:$PORT/loading.html" 2>/dev/null &

# Wait for user to close with Ctrl+C
trap "kill $SERVER_PID 2>/dev/null; echo ''; echo 'Server stopped.'; exit 0" INT TERM
echo "Press Ctrl+C to stop the server."
wait $SERVER_PID
