#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
H="$ROOT/.claude/hooks/block-shell-traps.sh"
S="$(mktemp -d)"
trap 'rm -rf "$S"' EXIT
git init -q "$S/r" && git -C "$S/r" -c user.email=t@t -c user.name=t commit -q --allow-empty -m init
printf 'x\n' > "$S/r/f" && git -C "$S/r" add f && git -C "$S/r" -c user.email=t@t -c user.name=t commit -q -m f
mkdir "$S/bin"; : > "$S/batch.pids"
cat > "$S/bin/pgrep" <<EOF
#!/usr/bin/env bash
"$(command -v pgrep)" "\$@" | grep -xFf "$S/batch.pids"
EOF
chmod +x "$S/bin/pgrep"
pass=0; fail=0
t() {
  local got r
  (cd "${3:-$S/r}" && jq -n --arg c "$1" '{tool_input:{command:$c}}' | PATH="$S/bin:$PATH" bash "$H" >/dev/null 2>"$S/err"); r=$?
  if [[ $r == 0 ]]; then got=allow; elif [[ $r == 2 ]]; then got=BLOCK; else got="ERR$r"; fi
  if [[ "$got" == "$2" ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL %-60s want %s got %s\n' "$1" "$2" "$got"; cat "$S/err"; fi
}
t 'supabase db reset' BLOCK
t $'supabase db \\\n  reset' BLOCK
t $'supa\\\nbase db reset' BLOCK
t $'cat <<EOF && supabase db reset\ntext\nEOF' BLOCK
t $'cat <<-\'END-TEXT\' | supabase db \\\n  reset\n\ttext\n\tEND-TEXT' BLOCK
t $'cat <<EOF\nsupabase db reset\nEOF' allow
t $'cat <<EOF\nEOF\nsupabase db reset' BLOCK
t $'git commit -m "$(cat <<\'EOF\'\nfix: don\'t retry\nEOF\n)" && supabase db reset && echo \'done\'' BLOCK
t $'echo "supabase db \\\n  reset"' allow
t $'cat <<< "text"\nsupabase db reset' BLOCK
t $'cat <<EOF # don\'t trim\ntext\nEOF\nsupabase db reset\necho \'done\'' BLOCK
t $'matches="$(grep \'"\' file)"\nsupabase db reset\necho \'done\'' BLOCK
t $'echo Lesson\\ #3 && supabase db reset' BLOCK
t 'cd /x && supabase db reset' BLOCK
t 'supabase db reset --yes' BLOCK
t 'scripts/db-reset.sh' allow
t 'echo "run supabase db reset first"' allow
t 'grep -n "supabase db reset" file' allow
t 'supabase migration repair --status applied 1 --yes' BLOCK
t 'supabase secrets set X=1 --yes' BLOCK
t 'supabase migration repair --status applied 1' allow
t 'supabase functions deploy' BLOCK
t 'supabase functions deploy --yes' BLOCK
t 'supabase functions deploy && echo done' BLOCK
t 'supabase functions deploy generate-invoices --yes' allow
t 'supabase functions deploy --help x' allow
t 'supabase config push' BLOCK
t 'supabase db query -f x.sql' BLOCK
t 'supabase db query --file=x.sql --local' BLOCK
t 'supabase db query "select 1"' allow
t 'git add a b 2>/dev/null' BLOCK
t 'git -C /r add . 2> /dev/null; git commit -m x' BLOCK
t 'git add a b' allow
t 'git config user.email x@x' BLOCK
t 'git config user.name "A B"' BLOCK
t 'cd /wt && git config --local user.name "A B" && git commit -m x' BLOCK
t 'git -C /wt config user.email x@x' BLOCK
t 'git config user.email' allow
t 'git config user.email && echo ok' allow
t 'git config user.email 2>/dev/null' allow
t 'git config --local --get user.email' allow
t 'git config --local --unset user.email' allow
t 'git -c user.name=t -c user.email=t@t commit -m x' allow
t 'n=$(grep -c foo f) && echo $n' BLOCK
t 'n=$(grep -c foo f; true) && echo $n' allow
t 'grep -c foo f && echo yes' BLOCK
t 'grep -nc foo f || echo none' BLOCK
t 'Q="docker exec db psql -At"; $Q -c x' BLOCK
t "Q='docker exec db psql' && sig=\$(\$Q -c x)" BLOCK
t 'P="psql -U postgres"; ${P} < f.sql' BLOCK
t 'CMD="a b"; echo $CMD' allow
t 'P=one; $P x' allow
t "bash -c 'Q=\"a b\"; \$Q'" allow
t 'grep -n foo f && echo yes' allow
t 'for path in a b; do echo $path; done' BLOCK
t 'for p in a b; do echo $p; done' allow
t 'left="1 2"; for id in $left; do echo $id; done' BLOCK
t 'for id in ${ids[@]}; do :; done' BLOCK
t 'for id in "${ids[@]}"; do :; done' allow
TABS="IFS=\$'\\t'"
t "$TABS"$' read -r a \\\n  b' BLOCK
t "cat <<EOF | $TABS"$' read -r a b\ntext\nEOF' BLOCK
t "while $TABS read -r a b c; do echo \$a; done < f.tsv" BLOCK
t "$TABS read -r a b <<< \"\$row\"" BLOCK
t "cut -f1-3 f.tsv | while $TABS read -r -u 3 a b; do :; done" BLOCK
t "$TABS read -ra cols < f.tsv" BLOCK
t "while IFS=\$'\\n\\t' read -r a b; do :; done < f" BLOCK
t "while $TABS read -r line; do echo \$line; done < f.tsv" allow
t "while IFS=\$'\\n' read -r a b; do :; done < f" allow
t "while IFS=, read -r a b; do :; done < f.csv" allow
t "awk -F'\\t' '{print \$3}' f.tsv" allow
t "grep -rn \"$TABS read -r a b\" scripts" allow
t "$(printf 'cat > x.sh <<%sEOF%s\nwhile %s read -r a b; do :; done\nEOF' "'" "'" "$TABS")" allow
t 'git reset --hard origin/main' allow
t 'git commit -m "never git reset --hard"' allow
printf 'y\n' >> "$S/r/f"
t 'git reset --hard origin/main' BLOCK
t 'git -C . reset --hard HEAD' BLOCK
t 'git reset --soft HEAD~1' allow
t 'git mv SwimChapterApp/lib/a.ts SwimChapterApp/features/a.ts' allow
printf 'sleep 30\n' > "$S/run-all-drivers.sh"
bash "$S/run-all-drivers.sh" & fake=$!
up() { pgrep -f 'run-all-drivers\.sh' | grep -xF "$fake" >/dev/null; }
for _ in $(seq 50); do up && break; sleep 0.1; done
up || { echo "FAIL the stand-in driver batch never started"; fail=$((fail+1)); }
t 'git mv SwimChapterApp/lib/a.ts SwimChapterApp/features/a.ts' allow
echo "$fake" > "$S/batch.pids"
t 'git mv SwimChapterApp/lib/a.ts SwimChapterApp/features/a.ts' BLOCK
t 'cd /x && git rm SwimChapterAdmin/lib/old.ts' BLOCK
t 'rm -f SwimChapterApp/lib/x.ts' BLOCK
t 'mv docs/a.md docs/b.md' allow
t 'git mv scripts/a.sh scripts/b.sh' allow
mkdir -p "$S/SwimChapterApp"
t 'git mv lib/referralShare.ts features/billing/referralShare.ts' BLOCK "$S/SwimChapterApp"
t 'cd SwimChapterAdmin && git rm lib/old.ts' BLOCK
kill "$fake" 2>/dev/null; wait "$fake" 2>/dev/null
t 'rm -f SwimChapterApp/lib/x.ts' allow
t 'git checkout 03b25e36 -- SwimChapterApp/lib/attendanceBulk.ts' BLOCK
t 'git -C /x checkout main~3 -- a.ts' BLOCK
t 'git checkout HEAD -- SwimChapterApp/lib/attendanceBulk.ts' allow
t 'git checkout -- SwimChapterApp/lib/attendanceBulk.ts' allow
t 'git checkout purge/f11' allow
t 'git show 03b25e36:a.ts > a.ts' allow
echo "block-shell-traps: $pass passed, $fail failed"
((fail == 0))
