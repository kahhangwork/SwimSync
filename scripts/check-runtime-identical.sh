#!/usr/bin/env bash
# "Type-only" is PROVEN, never judged by eye (§7.348). Wave 8
# (docs/plans/WAVE8_GENERATED_TYPES_PLAN.md, RISK 1).
#
# WHY. `as`, `: T`, `!` and `import`→`import type` are erased at build. `?.`, `??`,
# `|| ""`, a dropped payload key and a select-string edit are NOT — each changes what
# users see while looking like a type fix. A `types(…)` commit must exit 0 here;
# anything that does not is a `fix(…)` commit with a Bug-ledger row, a failing-first
# test and its `--only` driver.
#
# THE RULE, for every path that differs between <base> and <head> (renames = delete
# + add; the WORKING TREE is ignored — commit first):
#   - a modified non-test .ts/.tsx under SwimSyncApp/ or SwimSyncAdmin/ must
#     transpile to the same program (scripts/lib/runtime-identical.mjs — it states
#     its two normalisations);
#   - a DELETED non-test file there, any other changed source there (.js, .json,
#     package files, assets…), an ADDED file under an app's `app/` (a route — no
#     importer needed) or at an app's root (config, middleware), and any change under
#     supabase/migrations/ or supabase/config.toml are runtime changes outright;
#   - supabase/functions/ follows the same rules as an app (SwimSyncAdmin's TypeScript;
#     _shared/database.types.ts ignored, _shared/database.overrides.ts allow-listed; a new
#     <fn>/index.ts is a runtime change), EXCEPT generate-invoices/bench/ and every non-.ts
#     file there (deno.lock, deno.jsonc), which are runtime changes outright;
#   - an ADDED non-test .ts/.tsx is a runtime change too (a `.web.ts` silently replaces
#     its sibling on RN-web; `x.ts` beside `x/index.ts` changes what `./x` means),
#     EXCEPT: lib/database.overrides.ts (allow-listed), or a pure-type module — it
#     transpiles to nothing, has no platform extension, and shadows no sibling;
#   - ignored: test files (*.test.ts[x]), *.d.ts, *.md, .db-any-allowance,
#     lib/database.types.ts (type-only by G6's `import type` rule; G5 checks it), and
#     everything outside the two apps and supabase/.
#
# Usage: scripts/check-runtime-identical.sh [<base>=HEAD~1] [<head>=HEAD]
#   CI:  for every `types(…)` commit C in a push, run it with C~1 C.
# Needs each changed app's node_modules (its own TypeScript).
# Exit: 0 runtime-identical · 1 a runtime change · 2 the check itself is broken.

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

sh_canon() {
  bash --norc --noprofile -c "__ri_canon() {
$1
}
declare -f __ri_canon"
}

comments_mode() {
  local base=${1:-HEAD~1} head=${2:-HEAD} status path rc=0
  local js=() sql=() sh=() bad=() admin=0 app=0
  for r in "$base" "$head"; do
    git -C "$ROOT" rev-parse --verify --quiet "$r^{commit}" >/dev/null || { echo "✗ unknown revision: $r" >&2; exit 2; }
  done
  [[ "$(sh_canon $'a=1 # c\necho "$a"')" == "$(sh_canon $'a=1\necho "$a"')" ]] || { echo "✗ canary: shell canon kept a comment" >&2; exit 2; }
  [[ "$(sh_canon $'cat <<E\n# x\nE')" != "$(sh_canon $'cat <<E\nE')" ]] || { echo "✗ canary: shell canon lost a heredoc line" >&2; exit 2; }
  while IFS=$'\t' read -r status path; do
    if [[ "$status" != M ]]; then bad+=("$status $path (comments(…) commits only modify files)"); continue; fi
    case "$path" in
      *.md) ;;
      supabase/migrations/*|supabase/rollback/*|*/database.types.ts) bad+=("M $path (never purged)") ;;
      *.ts|*.tsx|*.js|*.mjs|*.cjs)
        js+=("$path")
        [[ "$path" == SwimSyncAdmin/* ]] && admin=1
        [[ "$path" == SwimSyncApp/* ]] && app=1 ;;
      *.sql) sql+=("$path") ;;
      *.sh) sh+=("$path") ;;
      *) bad+=("M $path (not TS/JS/SQL/SH — out of scope for a comment proof)") ;;
    esac
  done < <(git -C "$ROOT" diff --no-renames --name-status "$base" "$head")

  echo "comment-identity: $base → $head"
  for b in ${bad[@]+"${bad[@]}"}; do echo "✗ $b"; rc=1; done
  RI_MODE=comments node "$ROOT/scripts/lib/runtime-identical.mjs" "$ROOT" "$base" "$head" ${js[@]+"${js[@]}"} || rc=$?
  ((rc == 2)) && exit 2
  if ((${#sql[@]})); then node "$ROOT/scripts/lib/sql-strip.mjs" compare "$base" "$head" "${sql[@]}" || { (($? == 2)) && exit 2; rc=1; }; fi
  for p in ${sh[@]+"${sh[@]}"}; do
    local a b
    a="$(git -C "$ROOT" show "$base:$p")"; b="$(git -C "$ROOT" show "$head:$p")"
    if grep -qE "(^|[;&|[:space:]])awk 'NR>1 && /\\^#/" <<<"$a"; then echo "✗ $p prints its own header as --help: convert it to a usage() heredoc first"; rc=1; continue; fi
    if [[ "$a" == '#!'* && "$(head -1 <<<"$a")" != "$(head -1 <<<"$b")" ]]; then echo "✗ $p: line 1 (#!) changed"; rc=1; continue; fi
    if [[ "$(sh_canon "$a" 2>&1)" != "$(sh_canon "$b" 2>&1)" ]]; then echo "✗ SHELL CHANGE beyond comments: $p"; rc=1; fi
  done
  ((${#sh[@]})) && ((rc == 0)) && echo "✓ ${#sh[@]} .sh file(s): bash's canonical form identical"
  local all=(${js[@]+"${js[@]}"} ${sql[@]+"${sql[@]}"} ${sh[@]+"${sh[@]}"})
  if ((${#all[@]})); then node "$ROOT/scripts/lib/marker-census.mjs" "$base" "$head" "${all[@]}" || rc=1; fi
  ((admin)) && { node "$ROOT/scripts/lib/tailwind-comments.mjs" SwimSyncAdmin "$base" "$head" || { (($? == 2)) && exit 2; rc=1; }; }
  ((app)) && { node "$ROOT/scripts/lib/tailwind-comments.mjs" SwimSyncApp "$base" "$head" || { (($? == 2)) && exit 2; rc=1; }; }
  if ((rc)); then echo "  NOT comment-only → not a comments(…) commit."; exit 1; fi
  echo "✓ comment-only — a comments(…) label is allowed"
  exit 0
}

if [[ "${1:-}" == "--comments" ]]; then shift; comments_mode "$@"; fi

BASE=${1:-HEAD~1}
HEAD_REV=${2:-HEAD}

git -C "$ROOT" rev-parse --verify --quiet "$BASE^{commit}" >/dev/null || { echo "✗ unknown base: $BASE" >&2; exit 2; }
git -C "$ROOT" rev-parse --verify --quiet "$HEAD_REV^{commit}" >/dev/null || { echo "✗ unknown head: $HEAD_REV" >&2; exit 2; }

is_test() { [[ "$1" =~ \.test\.tsx?$ ]]; }

compare=(); runtime=(); added=(); added_check=()
while IFS=$'\t' read -r status path; do
  case "$path" in
    SwimSyncApp/*|SwimSyncAdmin/*)
      app=${path%%/*}; rel=${path#*/}; types_file=lib/database.types.ts; overrides_file=lib/database.overrides.ts ;;
    # config.toml carries each function's verify_jwt (P5): a deploy reads it.
    supabase/migrations/*|supabase/config.toml) runtime+=("$status $path"); continue ;;
    supabase/functions/*)
      # Edge Functions (EDGE_FUNCTIONS_REFACTOR_PLAN.md P3): the same transpile proof as the
      # apps, with SwimSyncAdmin's TypeScript. bench/ and every non-.ts file (deno.lock,
      # deno.jsonc) stay runtime changes outright; test.sh is test tooling.
      [[ "$path" == */test.sh ]] && continue
      [[ "$path" == supabase/functions/generate-invoices/bench/* ]] && { runtime+=("$status $path"); continue; }
      app=supabase/functions; rel=${path#supabase/functions/}
      types_file=_shared/database.types.ts; overrides_file=_shared/database.overrides.ts ;;
    *) continue ;;
  esac
  # *.d.ts declares types only and is never emitted.
  if is_test "$path" || [[ "$path" == *.md || "$path" == *.d.ts || "$rel" == .db-any-allowance || "$rel" == "$types_file" ]]; then
    continue
  fi
  if [[ "$path" =~ \.tsx?$ ]]; then
    case "$status" in
      M) compare+=("$path") ;;
      A) if [[ "$rel" == "$overrides_file" ]]; then added+=("$path (allow-listed)")
         else added_check+=("$path"); fi ;;
      *) runtime+=("$status $path") ;;
    esac
  else
    runtime+=("$status $path")
  fi
done < <(git -C "$ROOT" diff --no-renames --name-status "$BASE" "$HEAD_REV")

# An added file passes only as a pure-type module that cannot shadow anything.
for a in ${added_check[@]+"${added_check[@]}"}; do
  stem=${a%.*}
  why=""
  if [[ "$a" == supabase/functions/* ]]; then
    app=supabase/functions; ts_home=SwimSyncAdmin; rel=${a#supabase/functions/}
    # A function's index.ts is its entry point: a new one is a new deployable function.
    [[ "$rel" == */index.ts || "$rel" != */* ]] && why="function entry point or functions-root file"
  else
    app=${a%%/*}; ts_home=$app; rel=${a#*/}
    [[ "$rel" == app/* || "$rel" != */* ]] && why="route or app-root file"
  fi
  [[ -z "$why" && "$stem" =~ \.(web|native|ios|android)$ ]] && why="platform extension (replaces its sibling)"
  if [[ -z "$why" ]]; then
    for sib in "$stem.ts" "$stem.tsx" "$stem.js" "$stem/index.ts" "$stem/index.tsx" "$stem/index.js"; do
      [[ "$sib" != "$a" ]] && git -C "$ROOT" cat-file -e "$HEAD_REV:$sib" 2>/dev/null && { why="shadows/changes ./$(basename "$stem") ($sib exists)"; break; }
    done
  fi
  if [[ -z "$why" ]]; then
    emitted=$(git -C "$ROOT" show "$HEAD_REV:$a" | node -e '
      const ts = require(require("path").join(process.argv[1], process.argv[2], "node_modules/typescript"));
      let src = ""; process.stdin.on("data", (d) => (src += d)).on("end", () => {
        const js = ts.transpileModule(src, { fileName: process.argv[3], compilerOptions: { removeComments: true,
          jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext } }).outputText;
        process.stdout.write(js.replace(/^\s*export\s*\{\s*\}\s*;?\s*$/m, "").trim());
      });' "$ROOT" "$ts_home" "$a") || exit 2
    [[ -n "$emitted" ]] && why="new module with runtime code"
  fi
  if [[ -n "$why" ]]; then runtime+=("A $a ($why)"); else added+=("$a (pure types)"); fi
done

echo "runtime-identity: $BASE → $HEAD_REV"
for a in ${added[@]+"${added[@]}"}; do echo "  · added, no runtime effect: $a"; done

rc=0
if ((${#compare[@]})); then
  node "$ROOT/scripts/lib/runtime-identical.mjs" "$ROOT" "$BASE" "$HEAD_REV" "${compare[@]}" || rc=$?
  ((rc == 2)) && exit 2
else
  echo "✓ no modified app or function .ts/.tsx files"
fi
if ((${#runtime[@]})); then
  for r in "${runtime[@]}"; do echo "✗ RUNTIME CHANGE (not a transpilable type edit): $r"; done
  rc=1
fi
if ((rc)); then
  echo ""
  echo "  NOT runtime-identical → this is a fix(…) commit: Bug-ledger row, failing-first test, --only driver."
  exit 1
fi
echo "✓ runtime-identical — a types(…) label is allowed"
