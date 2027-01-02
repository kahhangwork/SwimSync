#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
C="${CHECK:-$ROOT/scripts/check-red-proof.sh}"
S="$(mktemp -d)" && [[ -d "$S" ]] || { echo "✗ no temporary directory, so nothing was tested" >&2; exit 2; }
trap 'rm -rf "$S"' EXIT
pass=0; fail=0
unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX
g() { git -C "$S" -c user.email=t@t -c user.name=t -c commit.gpgsign=false "$@"; }
verdict() { if [[ $1 == 0 ]]; then echo allow; elif [[ $1 == 1 ]]; then echo REFUSE; else echo "ERR$1"; fi; }
judge() {
  if [[ "$2" == "$3" ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL %-60s want %s got %s\n' "$1" "$3" "$2"; fi
}
put() { mkdir -p "$S/$(dirname "$1")"; echo "$RANDOM$RANDOM" >>"$S/$1"; g add -- "$1"; }
msg() {
  local r
  printf '%b' "$3" >"$S/.git/MSG"
  (cd "$S" && bash "$C" .git/MSG) >/dev/null 2>&1; r=$?
  judge "$1" "$(verdict $r)" "$2"
}

g init -q
g config core.hooksPath "$S/.git/hooks"
put SwimChapterApp/lib/old.test.ts
put SwimChapterApp/lib/pay.ts
g commit -qm base

put SwimChapterAdmin/lib/x.test.ts
msg 'a new test and a silent message' REFUSE 'test: add x\n\nadds a test\n'
msg 'a new test proven red' allow 'test: add x\n\nProven red without the fix.\n'
msg 'the proof in the subject' allow 'fix: x, red without the guard\n'
msg 'the proof only in a git comment line' REFUSE 'test: add x\n# proven red\n'
msg 'the proof only under the scissors line' REFUSE 'test: add x\n# ------------------------ >8 ------------------------\n+ proven red\n'
g rm -qf --cached SwimChapterAdmin/lib/x.test.ts

now=SwimChapterApp/lib/moved.test.ts; was="${now/Chapter/Sync}"
put "$was"
g commit -qm 'old folder'
g mv "$was" "$now"
msg 'a test that moved with its folder' allow 'refactor: move the folders\n'
put SwimChapterApp/lib/fresh.test.ts
msg 'a new test beside a moved one' REFUSE 'refactor: move the folders\n'
g reset -q --hard HEAD~1

put supabase/tests/café.test.sql
msg 'a new test with a non-ASCII name' REFUSE 'test: add x\n'
g rm -qf --cached supabase/tests/café.test.sql

put SwimChapterApp/lib/old.test.ts
msg 'an existing test edited' allow 'test: edit x\n'
put SwimChapterApp/lib/pay.ts
msg 'a test commit that changes app code' REFUSE 'test: edit x\n'
msg 'a fix commit that changes app code' allow 'fix: x\n'
g reset -q --hard
msg 'nothing staged' allow 'chore: empty\n'

(cd "$S" && bash "$C") >/dev/null 2>&1; judge 'no message file named' "$(verdict $?)" ERR2
(cd "$S" && bash "$C" .git/ABSENT) >/dev/null 2>&1; judge 'a message file that is not there' "$(verdict $?)" ERR2

mkdir -p "$S/.git/hooks"
printf '#!/usr/bin/env bash\nset -euo pipefail\n"%s" "$1"\n' "$C" >"$S/.git/hooks/commit-msg"
chmod +x "$S/.git/hooks/commit-msg"
commit() {
  local want="$1" name="$2" before after got; shift 2
  before="$(g rev-parse HEAD)"
  g "$@" >/dev/null 2>&1
  after="$(g rev-parse HEAD)"
  if [[ "$before" == "$after" ]]; then got=REFUSE; else got=allow; fi
  judge "$name" "$got" "$want"
}
g switch -qc side
put SwimChapterApp/lib/y.test.ts
commit REFUSE 'hook: a real commit with no proof' commit -m 'test: y'
commit allow 'hook: the same commit with a proof' commit -m 'test: y' -m 'Proven red on the old code.'
put SwimChapterApp/lib/z.test.ts
put docs/note.md
commit allow 'hook: a partial commit ignores the other staged test' commit -m 'docs: note' -- docs/note.md
commit REFUSE 'hook: a partial commit of the test itself' commit -m 'test: z' -- SwimChapterApp/lib/z.test.ts
g rm -qf --cached SwimChapterApp/lib/z.test.ts
g switch -q -
put docs/other.md
g commit -qm 'docs: other' >/dev/null 2>&1
commit allow 'hook: a merge that brings the test in' merge --no-ff -m 'merge side' side

echo "check-red-proof: $pass passed, $fail failed"
((fail == 0))
