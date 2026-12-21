#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ $# == 0 ]]; then
  bash "$0" codex
  exec bash "$0" claude
fi
reviewer="$1"
SCRIPT="$ROOT/scripts/$reviewer-review.sh"
if [[ "$reviewer" == codex ]]; then SCRIPT="${CODEX_REVIEW:-$SCRIPT}"; fi
S="$(mktemp -d)"
trap 'rm -rf "$S"' EXIT
mkdir -p "$S/bin" "$S/repo/scripts"
export PROMPT_FILE="$S/prompt"

cat >"$S/bin/codex" <<'STUB'
#!/usr/bin/env bash
if [[ "$1" == login ]]; then
  if [[ "$CASE" == signed-out ]]; then echo "Not logged in"; exit 1; fi
  echo "Logged in using ChatGPT"; exit 0
fi
out=""
while (($#)); do
  if [[ "$1" == -o ]]; then out="$2"; shift; fi
  shift
done
cat >"$PROMPT_FILE"
[[ "$CASE" == no-header ]] || printf 'model: stub-model\nreasoning effort: low\n' >&2
case "$CASE" in
  fails) echo "stub: usage limit reached" >&2; exit 1 ;;
  fails-after-reply) printf 'NO FINDINGS\nREVIEW COMPLETE\n' >"$out"; exit 1 ;;
  empty) : >"$out" ;;
  chatter) echo "I could not read the diff. No P1 was looked for." >"$out" ;;
  severity-chatter) echo "P1/P2/P3 findings unavailable because I could not read the diff." >"$out" ;;
  time-chatter) echo "P1/P2/P3 findings unavailable: git diff failed at 10:42." >"$out" ;;
  path-chatter) echo "P1 review incomplete: sandbox denied a.txt:1, so I could not read the diff." >"$out" ;;
  shaped-chatter) echo "P1 a.txt:1 I could not read the diff because access was denied." >"$out" ;;
  not-complete) printf 'P1 a.txt:1 Access denied.\nNOT REVIEW COMPLETE\n' >"$out" ;;
  no-marker) echo "NO FINDINGS" >"$out" ;;
  marker-only) echo "REVIEW COMPLETE" >"$out" ;;
  clean-with-prose) printf 'NO FINDINGS\nI read the diff.\nREVIEW COMPLETE\n' >"$out" ;;
  findings) printf 'P2 — a.txt:1 — wrong value.\n\nREVIEW COMPLETE\n' >"$out" ;;
  numbered) printf '1. **P1** a.txt:1 wrong value.\n**REVIEW COMPLETE**' >"$out" ;;
  *) printf 'NO FINDINGS\nREVIEW COMPLETE\n' >"$out" ;;
esac
STUB
chmod +x "$S/bin/codex"

cat >"$S/bin/claude" <<'STUB'
#!/usr/bin/env bash
set -eu
if [[ "$1" == auth ]]; then
  [[ "$CASE" != signed-out ]] || exit 1
  echo '{"loggedIn":true}'
  exit 0
fi
[[ "$*" == *"--tools Read,Grep,Glob "* && "$*" == *"--restricted "* && "$*" == *"--strict-mcp-config "* ]]
out="$PROMPT_FILE.reply"
rc=0
codex -o "$out" 2>"$out.log" || rc=$?
if ((rc)); then cat "$out.log" >&2; exit "$rc"; fi
jq -n --rawfile result "$out" --arg c "$CASE" '{result:$result,is_error:($c=="api-error"),modelUsage:(if $c=="no-header" then {} else {"stub-model":{}} end)}'
STUB
chmod +x "$S/bin/claude"
cd "$S/repo"
mkdir scripts/lib
cp "$ROOT/scripts/lib/outside-review.sh" scripts/lib/
cp "$SCRIPT" "scripts/$reviewer-review.sh"
printf '#!/usr/bin/env bash\necho "trap for $2"\n' >scripts/check-feature-maps.sh
chmod +x scripts/*.sh
git init -q -b main .
git config user.name t
git config user.email t
git config core.hooksPath /dev/null
echo one >a.txt
git add . && git commit -qm base
FORK="$(git rev-parse HEAD)"
git checkout -qb work
echo two >a.txt && git commit -qam work
git checkout -q main
echo moved >b.txt && git add b.txt && git commit -qm "main moved"
git checkout -q work

bad=0
expect() {
  local name="$1" want="$2" text="$3" got=0
  shift 3
  OUTPUT="$(PATH="$S/bin:$PATH" CASE="$name" "scripts/$reviewer-review.sh" "$@" 2>&1)" || got=$?
  if [[ "$got" != "$want" || "$OUTPUT" != *"$text"* ]]; then
    echo "✗ $name: want exit $want with '$text', got exit $got:"; sed 's/^/    /' <<<"$OUTPUT"; bad=1
  fi
}

expect clean 0 "NO FINDINGS" main
[[ "$OUTPUT" == *"stub-model"* ]] || { echo "✗ clean: the model is not named"; bad=1; }
grep -qF "git diff $FORK" "$PROMPT_FILE" || { echo "✗ the prompt does not diff from the merge-base once main has moved"; bad=1; }
grep -qF "trap for $FORK" "$PROMPT_FILE" || { echo "✗ the traps are not read from the merge-base"; bad=1; }
grep -qF 'exactly two lines' "$PROMPT_FILE" || { echo "✗ the clean reply format must specify exactly two lines"; bad=1; }
WORDS="$(sed '/^REVIEW INPUT$/,$d' "$PROMPT_FILE" | grep -v '^trap for ' | wc -w | tr -d ' ')"
((WORDS <= 190)) || { echo "✗ the brief is $WORDS words (limit 190) — keep it short and open-ended: the goal, not a checklist"; bad=1; }
if [[ "$reviewer" == claude ]]; then
  grep -qx '+two' "$PROMPT_FILE"
  expect api-error 4 "NOT a clean review" main
fi
SWIMSYNC_REVIEW_ACTIVE=1 expect nested 2 "nested" main
expect findings 0 "P2" main
expect numbered 0 "P1" main
expect fails 4 "usage limit reached" main
expect fails-after-reply 4 "NOT a clean review" main
expect empty 4 "replied with nothing" main
expect chatter 4 "could not read the diff" main
expect severity-chatter 4 "could not read the diff" main
expect time-chatter 4 "NOT a clean review" main
expect path-chatter 4 "NOT a clean review" main
expect shaped-chatter 4 "NOT a clean review" main
expect not-complete 4 "NOT a clean review" main
expect no-marker 4 "NOT a clean review" main
expect marker-only 4 "NOT a clean review" main
expect clean-with-prose 4 "NOT a clean review" main
expect no-header 0 "model not reported" main
expect signed-out 3 "fallback" main
expect bad-base 2 "unknown base" no-such-ref
expect bad-flag 2 "usage" --nope
expect no-change 2 "nothing changed" work

AT='@'
EMAIL="someone${AT}example.com"
PHONE="9123$((4000 + 567))"
leak() {
  local name="$1" want="$2" text="$3"
  printf '%s\n' "$text" >>a.txt
  expect "$name" "$want" "$([[ "$want" == 5 ]] && echo "a.txt:2" || echo "NO FINDINGS")" main
  [[ "$want" != 5 || "$OUTPUT" != *"$text"* ]] || { echo "✗ $name: the data itself was printed"; bad=1; }
  git checkout -q a.txt
}
leak email 5 "$EMAIL"
leak hex-email 5 "abcdef0123456789${AT}example.com"
leak phone 5 "$PHONE"
leak phone-65 5 "+65$PHONE"
leak phone-spaced 5 "${PHONE:0:4} ${PHONE:4}"
leak phone-two-spaces 5 "${PHONE:0:4}  ${PHONE:4}"
leak phone-0065 5 "0065$PHONE"
leak phone-after-word 5 "Tel$PHONE"
leak phone-after-escape 5 "x='a\n$PHONE'"
leak phone-after-hex-letter 5 "Office$PHONE"
leak added-plus-line 5 "++ $EMAIL"
leak run-id 0 "4$PHONE"
leak sha 0 "a${PHONE}f0c1d2e3b4a5968778695a4b3c2d1e0"
leak package 0 "supabase-js${AT}2.45.0"

echo "$EMAIL" >"new file.txt"
expect untracked 5 "new file.txt:1" main
echo x >"$EMAIL.csv"
expect untracked-name 5 "a file name" main
git add "$EMAIL.csv"
expect staged-name 5 "a file name" main
git rm -qf "$EMAIL.csv"
echo staged >a.txt && git add a.txt && echo two >a.txt
expect half-staged 2 "a.txt" main
git checkout -q HEAD -- a.txt
expect allowed 0 "NO FINDINGS" --allow-data main
rm "new file.txt"
echo "$EMAIL" >"$S/outside.txt"
ln -s "$S/outside.txt" linked.txt
expect symlink 0 "NO FINDINGS" main
rm linked.txt
git checkout -q main
printf 'keep\n%s\n' "$EMAIL" >c.txt
echo "$EMAIL" >"$EMAIL.csv"
git add . && git commit -qm "holds data"
git checkout -qb removal
echo keep >c.txt
expect removed-line 5 "c.txt:2 (removed)" main
[[ "$OUTPUT" != *"$EMAIL"* ]] || { echo "✗ removed-line: the data itself was printed"; bad=1; }
git rm -qf c.txt
expect removed-file 5 "c.txt:2 (removed)" main
git reset -q --hard
git rm -qf "$EMAIL.csv"
expect removed-name 5 "a file name" main
[[ "$OUTPUT" != *"$EMAIL"* ]] || { echo "✗ removed-name: the name itself was printed"; bad=1; }
expect removed-allowed 0 "NO FINDINGS" --allow-data main
git reset -q --hard
git checkout -q work
git config diff.mnemonicPrefix true
leak mnemonic-prefix 5 "$EMAIL"
[[ "$OUTPUT" == *"    a.txt:2"* ]] || { echo "✗ mnemonic-prefix: the path is not the file's own"; bad=1; }

printf 'Contact %s\n  before\n' "$EMAIL" >context.txt
git add context.txt && git commit -qm "contact above change"
printf 'Contact %s\n  after\n' "$EMAIL" >context.txt
expect heading 5 'context.txt:2 (diff heading)' HEAD
[[ "$OUTPUT" != *"$EMAIL"* ]] || { echo "✗ heading leaked"; bad=1; }
((bad == 0)) || exit 1
echo "✓ $reviewer-review: a failed or empty run is never a pass, it diffs from the merge-base, and personal data stops it"
