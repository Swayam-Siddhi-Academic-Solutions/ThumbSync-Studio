#!/bin/bash
# Install the independent Seed-VC project in a user-owned virtual environment.
# Run only after reviewing this file. No sudo, credentials, or system-wide pip.
set -euo pipefail
APP_HOME="${THUMBSYNC_VOICE_HOME:-$HOME/.thumbsync-voice}"
SEED="$APP_HOME/seed-vc"
VENV="$APP_HOME/venv"
if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This installer is for macOS. See README.md for manual Linux setup."
  exit 1
fi
for bin in git ffmpeg ffprobe python3.10; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Missing $bin. With Homebrew installed, run: brew install git python@3.10 ffmpeg"
    exit 1
  fi
done
mkdir -p "$APP_HOME"
if [[ ! -f "$SEED/inference.py" ]]; then
  if [[ -e "$SEED" ]]; then
    echo "Unexpected existing folder: $SEED. Inspect it before continuing."
    exit 1
  fi
  git clone --depth 1 https://github.com/Plachtaa/seed-vc.git "$SEED"
fi
if [[ ! -x "$VENV/bin/python" ]]; then python3.10 -m venv "$VENV"; fi
"$VENV/bin/python" -m pip install --upgrade pip setuptools wheel
"$VENV/bin/python" -m pip install -r "$SEED/requirements-mac.txt"
"$VENV/bin/python" -m pip check
"$VENV/bin/python" -c 'import torch, librosa, soundfile; print("PyTorch:",torch.__version__); print("Apple MPS available:", torch.backends.mps.is_available())'
echo "Setup complete. Models will download on the first conversion."
echo "Launch with: bash voice-changer/neural/start-mac.sh"
