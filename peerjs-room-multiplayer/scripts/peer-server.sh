#!/usr/bin/env bash
# Local PeerJS signaling server for multiplayer tests.
#
# Usage:
#   ./peer-server.sh [port]
#   HOST=0.0.0.0 ./peer-server.sh 19000
#
# The client should use:
#   ?peerserver=127.0.0.1:19000
#   { host, port, path: '/', secure: false, config: { iceServers: [] } }
#
# Requires Node.js/npm and network access on the first run (installs peer@1.0.2
# into a temporary directory only).

set -euo pipefail

PORT="${1:-19000}"
HOST="${HOST:-127.0.0.1}"
WORK="${TMPDIR:-/tmp}/peerjs-room-server"

command -v node >/dev/null 2>&1 || { echo "node is required" >&2; exit 1; }
command -v npm >/dev/null 2>&1 || { echo "npm is required" >&2; exit 1; }

mkdir -p "$WORK"
cd "$WORK"

if [ ! -d node_modules/peer ]; then
  echo "Installing peer@1.0.2 into $WORK ..." >&2
  npm init -y >/dev/null
  npm install peer@1.0.2 >/dev/null
fi

echo "PeerJS server: ws://$HOST:$PORT/ (path /)" >&2
exec node node_modules/peer/dist/bin/peerjs.js --host "$HOST" --port "$PORT" --path /
