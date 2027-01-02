#!/usr/bin/env bash
set -uo pipefail

POLL=${WATCH_POLL:-60}
FAIL_LIMIT=3
DEADLINE_MIN=180

ids=()
while (($#)); do
  case "$1" in
    --deadline) DEADLINE_MIN="$2"; shift 2 ;;
    *) [[ $1 =~ ^[0-9]+$ ]] || { echo "BROKEN  not a run id: '$1' (one id per argument)"; exit 2; }
       ids+=("$1"); shift ;;
  esac
done
((${#ids[@]})) || { echo "usage: $0 <run-id> [<run-id>...] [--deadline <minutes>]" >&2; exit 2; }

nfail=(); for i in "${!ids[@]}"; do nfail[i]=0; done
end=$((SECONDS + DEADLINE_MIN * 60))
while ((${#ids[@]})); do
  left=(); lfail=()
  for i in "${!ids[@]}"; do
    id=${ids[i]}; f=${nfail[i]}
    if out=$(gh run view "$id" --json status,conclusion,workflowName,headSha \
               -q '"\(.status)|\(.conclusion)|\(.workflowName)|\(.headSha[0:7])"' 2>&1); then
      f=0
      IFS='|' read -r status conclusion name sha <<<"$out"
      if [[ $status == completed ]]; then
        echo "RUN  $id $name on $sha: ${conclusion:-?} — https://github.com/kahhangwork/SwimChapter/actions/runs/$id"
      else
        left+=("$id"); lfail+=("$f")
      fi
    else
      f=$((f + 1))
      if ((f >= FAIL_LIMIT)); then
        echo "BROKEN  $id: gh run view failed ${FAIL_LIMIT}× — ${out//$'\n'/ }"
        exit 2
      fi
      left+=("$id"); lfail+=("$f")
    fi
  done
  ids=("${left[@]+"${left[@]}"}"); nfail=("${lfail[@]+"${lfail[@]}"}")
  ((${#ids[@]})) || exit 0
  if ((SECONDS >= end)); then
    echo "TIMEOUT  still running after ${DEADLINE_MIN} min: ${ids[*]}"
    exit 3
  fi
  sleep "$POLL"
done
