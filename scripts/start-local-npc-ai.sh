#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
NEARY_AI_DIR="${NEARY_AI_DIR:-$PWD/.local-npc-ai}"
NEARY_AI_PYTHON="${NEARY_AI_PYTHON:-$NEARY_AI_DIR/venv/bin/python}"
NEARY_AI_MODELS="${NEARY_AI_MODELS:-$NEARY_AI_DIR/models}"
if [ ! -x "$NEARY_AI_PYTHON" ]; then
  echo '먼저 npm run npc:setup 을 실행하세요.' >&2
  exit 1
fi
VITE_BASE_PATH=./ npm run build
# Fully local after the one-time setup. Bind only to this computer.
export HF_HUB_OFFLINE=1
exec "$NEARY_AI_PYTHON" tools/npc-conversation/server.py --models "$NEARY_AI_MODELS"
