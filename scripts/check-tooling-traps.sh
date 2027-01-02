#!/usr/bin/env bash
set -euo pipefail
ROOT="${TRAPS_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
cd "$ROOT"

fails=0
fail() { echo "✗ $1"; fails=$((fails + 1)); }

hits="$(git grep -nE "from[[:space:]]+['\"]https://esm\.sh/" -- supabase/functions || true)"
[[ -z "$hits" ]] || fail "an Edge Function imports from esm.sh — it rebuilds bundles and breaks deno.lock; import npm:@supabase/supabase-js@<pinned> (§7.385):
$hits"

for name in $(git grep -hoE 'functions\.invoke\([[:space:]]*"[a-z0-9-]+"' -- SwimChapterApp SwimChapterAdmin ':!*.test.*' | grep -oE '"[a-z0-9-]+"' | tr -d '"' | sort -u); do
  idx="supabase/functions/$name/index.ts"
  if [[ ! -f "$idx" ]]; then fail "functions.invoke(\"$name\") has no $idx"; continue; fi
  grep -qE '\bwithCors\b' "$idx" || fail "$name is invoked from a browser but $idx does not wrap its handler in withCors (_shared/cors.ts) — a CORS failure there is invisible (§7.408)"
done

redir="$(python3 -I - <<'PY'
import re, subprocess
toml = open('supabase/config.toml').read()
m = re.search(r'additional_redirect_urls\s*=\s*\[(.*?)\]', toml, re.S)
listed = set(re.findall(r'"([^"]+)"', re.sub(r'#[^\n]*', '', m.group(1)))) if m else set()
origins = {'app': ['http://localhost:8081', 'https://app.swimchapter.com', 'https://swimsync.sg'],
           'admin': ['http://localhost:3000', 'https://admin.swimchapter.com', 'https://admin.swimsync.sg']}
src = subprocess.run(['git', 'grep', '-nE', r'(redirectTo|location\.origin)', '--', 'SwimChapterApp', 'SwimChapterAdmin', ':!*.test.*'],
                     capture_output=True, text=True).stdout
seen = 0
for line in src.splitlines():
    path, _, text = line.split(':', 2)
    for p in re.findall(r'(?:origin\}?|APP_URL[^}]*\}|adminUrlFor\([^)]*\)\})["`+\s]*"?(/[a-z][a-z0-9-]*)', text):
        app = 'app' if path.startswith('SwimChapterApp/') or 'APP_URL' in text else 'admin'
        seen += 1
        for o in origins[app]:
            if o + p not in listed:
                print(f'{path}: {o}{p}')
if seen < 4:
    print(f'BROKEN: only {seen} redirect sites found in the apps — has the redirect shape changed?')
PY
)"
[[ -z "$redir" ]] || fail "a redirect the apps send is not in supabase/config.toml additional_redirect_urls — Supabase silently substitutes site_url; add it here AND in the prod dashboard (§7.41):
$redir"

f=scripts/prod-query-ro.sh
code="$(grep -vE '^[[:space:]]*#' "$f")"
grep -qE -- '--read-only' <<<"$code" && grep -qE -- '--remote' <<<"$code" && ! grep -qE -- '--yes' <<<"$code" \
  || fail "$f must run supabase db query --read-only --remote, never --yes (§7.407)"

while IFS= read -r m; do
  [[ -z "$m" ]] && continue
  file="${m%%:*}"; arg="$(sed -nE 's/.*--commit[[:space:]]+("?)(\$\(git rev-parse|\$\{?[A-Za-z_]+\}?)?.*/\2/p' <<<"$m")"
  if [[ "$arg" == '$(git rev-parse' ]]; then continue; fi
  var="$(tr -d '${}' <<<"$arg")"
  if [[ -n "$var" ]] && grep -qE "^[[:space:]]*(local[[:space:]]+)?$var=\"?\\\$\(git rev-parse" "$file"; then continue; fi
  fail "gh run list --commit needs the FULL sha — a short one matches nothing and exits 0 (§7.389): $m"
done < <(git grep -nE '^[^#]*gh run list[^|#]*--commit' -- '*.sh' ':!scripts/check-tooling-traps.sh' || true)

hits="$(git grep -nE '^[^#]*supabase[[:space:]]+(db[[:space:]]+(push|dump|query)|migration[[:space:]]+list)' -- 'scripts/*.sh' 'scripts/**/*.sh' '.claude/skills/**/*.sh' \
  | grep -vE -- '--(remote|local|linked|db-url)' || true)"
[[ -z "$hits" ]] || fail "a supabase database command with no target — CLI v3 defaults to the LOCAL stack and exits 0; spell --remote or --local (§7.405):
$hits"

hits="$(git grep -nE '^[^#]*awk[^|#]*length\(' -- '*.sh' ':!scripts/check-tooling-traps.sh' || true)"
[[ -z "$hits" ]] || fail "awk length() counts BYTES on macOS — use perl -CSD -nle 'print length' (§7.283):
$hits"

hits="$(git grep -nE 'supabase_(db|kong|rest|auth|storage|realtime|edge_runtime|studio)([^a-z]|$)' \
    -- '*.sh' '*.mjs' '*.ts' '*.yml' ':!scripts/check-tooling-traps.sh' ':!scripts/test-check-tooling-traps.sh' \
  | sed -E 's/supabase_[a-z_]+_SwimSync([^A-Za-z0-9_]|$)//g; s/(^|[^^])supabase_[a-z_]+_\$/\1/g; s/supabase_(auth|storage|realtime)_admin//g' \
  | grep -E 'supabase_(db|kong|rest|auth|storage|realtime|edge_runtime|studio)([^a-z]|$)' || true)"
[[ -z "$hits" ]] || fail "a local container is looked up by part of its name — with two stacks running that can wipe or read the wrong one; name it in full, supabase_db_SwimSync:
$hits"

if ((fails)); then exit 1; fi
echo "✓ tooling traps: esm.sh, browser CORS, auth redirects, read-only prod query, gh full sha, CLI target, awk length, local container names"
