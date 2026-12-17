#!/usr/bin/env bash
set -euo pipefail

cmd="$(jq -r '.tool_input.command // empty')"

stripped="$(printf '%s' "$cmd" | perl -0777 -pe '
  s/<<-?\s*([\x27"]?)(\w+)\1[^\n]*\n.*?\n\s*\2[ \t]*(?=\n|\z)//gs;
  s/\x27[^\x27]*\x27//g;
  s/"(?:[^"\\]|\\.)*"//g;
')"

AT='(^|[;&|(])[[:space:]]*'

block() { echo "Blocked: $1" >&2; exit 2; }

has() { grep -Eq -- "$1" <<<"$stripped"; }

if has "${AT}supabase[[:space:]]+db[[:space:]]+reset([^[:alnum:]_-]|\$)"; then
  has '(^|[[:space:]])--yes([[:space:]]|$)' && block "--yes on supabase db reset — never (§7.406)."
  block "bare supabase db reset leaves kong pointing at a dead auth container (502). Use scripts/db-reset.sh (§7.44)."
fi
has "${AT}supabase[[:space:]]+(migration[[:space:]]+repair|secrets)[^;&|]*--yes" \
  && block "--yes is allowed only in /deploy's two forms (db push --remote, functions deploy <name>) — §7.406."
if has "${AT}supabase[[:space:]]+functions[[:space:]]+deploy([[:space:]]+-[^[:space:]]+)*[[:space:]]*(\$|[;&|)])"; then
  block "supabase functions deploy with no function name ships EVERY function, the billing engine included — name one (§7.406)."
fi
has "${AT}supabase[[:space:]]+config[[:space:]]+push" \
  && block "supabase config push overwrites the WHOLE remote auth config — PATCH /v1/projects/{ref}/config/auth instead (§7.210)."
has "${AT}supabase[[:space:]]+db[[:space:]]+query[^;&|]*(-f|--file)([[:space:]=]|\$)" \
  && block "supabase db query -f runs ONE statement — use docker exec -i supabase_db_SwimSync psql -v ON_ERROR_STOP=1 < file (§7.404)."
has "${AT}git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+config([[:space:]]+--local)?[[:space:]]+user\.(name|email)([[:space:]]+[^-<>;&|0-9[:space:]]|[[:space:]]{2}|[[:space:]]\$)" \
  && block "git config user.* in a worktree writes the config every checkout shares — pass it per command: git -c user.name=… -c user.email=… commit (§7.416)."
has "${AT}git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+add[^;&|]*2>[[:space:]]*/dev/null" \
  && block "never silence git add — a failed pathspec stages NOTHING and the error is the evidence (§7.242)."
has "${AT}grep[[:space:]]+(-[[:alpha:]]*c[[:alpha:]]*[[:space:]])[^;&|]*(&&|\|\|)" \
  && block "grep -c exits 1 when it counts zero, so the chain takes the wrong branch — capture N=\$(grep -c …; true) (§7.353)."
has "${AT}for[[:space:]]+path[[:space:]]+in([[:space:]]|\$)" \
  && block "zsh ties \`path\` to PATH — a loop over it empties PATH. Use another name (§7.384)."
has "${AT}for[[:space:]]+[[:alnum:]_]+[[:space:]]+in[[:space:]]+\\\$[[:alnum:]_{]" \
  && block "zsh does not word-split \`for x in \$LIST\` — it runs once with the whole string. Put it in a bash script or an array (§7.340)."
tab_read="$(perl -0777 -ne '
  s/<<-?\s*([\x27"]?)(\w+)\1[^\n]*\n.*?\n\s*\2[ \t]*(?=\n|\z)//gs;
  s/\$\x27[^\x27]*\\(?:t|x09|011)[^\x27]*\x27/TAB/g;
  s/\x27[^\x27]*\x27//g;
  s/"(?:[^"\\]|\\.)*"//g;
  while (/(?:^|[\s;&|(])IFS=TAB\s+read((?:\s+-\w+(?:\s+\d+)?)*)((?:[ \t]+[A-Za-z_]\w*)*)/g) {
    my ($flags, $names) = ($1, $2);
    print 1 if $flags =~ /-\w*a/i || (() = $names =~ /\w+/g) > 1;
  }
' <<<"$cmd")"
[[ -n "$tab_read" ]] \
  && block "a tab IFS collapses empty columns, so every later field shifts left unseen — read the TSV with awk -F'\\t', cut -f, or node."
while IFS= read -r v; do
  [[ -n "$v" ]] && has "${AT}\\\$\{?${v}\}?([^[:alnum:]_]|\$)" \
    && block "zsh runs \$${v} as ONE command name because it holds several words. Use a function or a bash script (§7.340)."
done < <(perl -ne 'while (/(?:^|[;&|(\s])([A-Za-z_]\w*)=(["\x27])([^"\x27]*\s[^"\x27]*)\2/g) { print "$1\n" }' <<<"$cmd")
if has "${AT}(git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+)?(mv|rm)[[:space:]]" \
  && { has "Swim(SyncApp|SyncAdmin)(/|[[:space:]]|\$)" || [[ "$PWD" =~ /Swim(SyncApp|SyncAdmin)(/|$) ]]; } \
  && pgrep -f 'run-all-drivers\.sh|node [^ ]*verify-[a-z0-9-]+\.mjs' >/dev/null 2>&1; then
  block "a UI driver batch is running, and moving or deleting an imported module breaks every screen the bundler serves mid-run — wait for the batch to finish (§7.261)."
fi
has "${AT}git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+checkout[[:space:]]+([^-[:space:]][^[:space:]]*)[[:space:]]+--([[:space:]]|\$)" \
  && ! has "${AT}git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+checkout[[:space:]]+HEAD[[:space:]]+--([[:space:]]|\$)" \
  && block "git checkout <rev> -- <path> STAGES the old file, so git diff and git restore both look clean — write it with git show <rev>:<path> > <path>, restore with git checkout HEAD -- <path> (§7.311)."
if has "${AT}git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+reset[^;&|]*--hard"; then
  dir="$({ grep -oE 'git[[:space:]]+-C[[:space:]]+[^[:space:]]+' <<<"$stripped" || true; } | head -1 | awk '{print $3}')"
  dirty="$(git -C "${dir:-.}" status --porcelain --untracked-files=no 2>/dev/null || true)"
  [[ -n "$dirty" ]] && block "git reset --hard on a dirty tree discards uncommitted work — commit a WIP first (§7.343)."
fi
exit 0
