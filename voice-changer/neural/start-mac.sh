#!/bin/bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_HOME="${THUMBSYNC_VOICE_HOME:-$HOME/.thumbsync-voice}"
SEED="$APP_HOME/seed-vc"
PY="$APP_HOME/venv/bin/python"
if [[ ! -f "$SEED/inference.py" || ! -x "$PY" ]]; then
  echo "Run install-mac.sh first."
  exit 1
fi
export PYTORCH_ENABLE_MPS_FALLBACK=1
exec "$PY" "$HERE/server.py" --seed-dir "$SEED" --python "$PY"
