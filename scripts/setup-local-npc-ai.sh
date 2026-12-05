#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
if [ "$(uname -s)" != Darwin ] || [ "$(uname -m)" != arm64 ]; then
  echo '이 로컬 AI 실행기는 Apple Silicon Mac용입니다.' >&2
  exit 1
fi
NEARY_AI_DIR="${NEARY_AI_DIR:-$PWD/.local-npc-ai}"
python3 -m venv "$NEARY_AI_DIR/venv"
"$NEARY_AI_DIR/venv/bin/python" -m pip install -r tools/npc-conversation/requirements.txt
"$NEARY_AI_DIR/venv/bin/python" tools/npc-conversation/download.py --models "$NEARY_AI_DIR/models"
echo '설치 완료. npm run npc:start 를 실행하세요.'
