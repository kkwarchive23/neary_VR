#!/bin/bash
set -eu
# Dedicated test profile only. Never run NPC audio tests through an audible browser.
NEARY_QA_CHROME="${NEARY_QA_CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
NEARY_QA_PROFILE="${TMPDIR:-/private/tmp}/neary-vr-qa-muted"
exec "$NEARY_QA_CHROME" --headless=new --enable-automation --mute-audio \
  --remote-debugging-port=9223 --user-data-dir="$NEARY_QA_PROFILE" \
  --no-first-run --no-default-browser-check --window-size=1600,1000 about:blank
