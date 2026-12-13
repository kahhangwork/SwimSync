#!/usr/bin/env bash
# Regenerate Phase 1's numbers and docs/plans/{GOTCHA,FENCE}_TRIAGE.* from the repo root.
# GOTCHA rows are sub-agent output (not recomputable); they are read back from GOTCHA_TRIAGE.json.
# Usage: docs/plans/comment-purge-phase1/run.sh <scratch-dir> [<out-dir, default docs/plans>]
set -euo pipefail
D=$(cd "$1" && pwd); OUT=$(cd "${2:-docs/plans}" && pwd); H=$(cd "$(dirname "$0")" && pwd)
python3 -I "$H/fences.py" "$D"
python3 -I "$H/blocks.py" "$D"
python3 -I "$H/kclass.py" "$D"
bash "$H/b6.sh" "$D"
(cd "$H" && python3 -I gen.py "$D" "$OUT")
