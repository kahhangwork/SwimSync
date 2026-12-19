#!/usr/bin/env bash
set -euo pipefail
exec bash "$(dirname "$0")/lib/outside-review.sh" claude "$@"
