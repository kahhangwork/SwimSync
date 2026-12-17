#!/usr/bin/env bash
set -euo pipefail

[[ "${SWIMSYNC_UNATTENDED:-}" == 1 ]] || { cat >/dev/null; exit 0; }

cmd="$(jq -r '.tool_input.command // empty')"

stripped="$(printf '%s' "$cmd" | perl -0777 -pe '
  s/<<-?\s*([\x27"]?)(\w+)\1[^\n]*\n.*?\n\s*\2[ \t]*(?=\n|\z)//gs;
  s/\x27[^\x27]*\x27//g;
  s/"(?:[^"\\]|\\.)*"//g;
')"

W='(^|[[:space:];&|(/])'
E='([[:space:];&|)]|$)'
inner=""
grep -Eq "${W}((ba|z|da)?sh[[:space:]]+-[[:alpha:]]*c|eval)([[:space:]]|\$)" <<<"$stripped" && inner="$(tr -d "\"'" <<<"$cmd")"

block() {
  echo "Blocked (SWIMSYNC_UNATTENDED): $1 The overnight loop stops this item and logs it for the user (WORKFLOW_IMPROVEMENT_PLAN Unit 4)." >&2
  exit 2
}

has() { grep -Eq -- "$1" <<<"$stripped" || { [[ -n "$inner" ]] && grep -Eq -- "$1" <<<"$inner"; }; }

has "${W}git([[:space:]]+[^;&|[:space:]]+)*[[:space:]]+push${E}" \
  && block "git push — only the user ships, in the morning, through /deploy."
has "${W}git([[:space:]]+[^;&|[:space:]]+)*[[:space:]]+(commit|merge|rebase|am|cherry-pick)[^;&|]*[[:space:]](--no-verify|-[[:alpha:]]*n[[:alpha:]]*)${E}" \
  && block "skipping the pre-commit hook — it runs the scope check while unattended."
has "${W}git[^;&|]*core\.hooksPath" \
  && block "changing core.hooksPath — it turns off the pre-commit scope check."
has "require-deploy-skill\.sh[^;&|]*[[:space:]]mark${E}" \
  && block "the deploy hook's mark — only /deploy runs it (§7.409)."
has "${W}supabase[^;&|]*[[:space:]](--remote|--linked|--db-url|--project-ref)([[:space:]=]|\$)" \
  && block "a supabase command aimed at the cloud project."
has "${W}supabase([[:space:]]+-[^[:space:]]+)*[[:space:]]+(functions[[:space:]]+deploy|db[[:space:]]+push|link)${E}" \
  && block "supabase deploy, push or link."
has "prod-query-ro\.sh" \
  && block "reading production."
has "${W}vercel${E}" \
  && block "the vercel CLI."
has "${W}gh[[:space:]]+(workflow[[:space:]]+run|run[[:space:]]+rerun)${E}" \
  && block "dispatching or re-running CI — the nightly runs only on the user's word."
while IFS= read -r seg; do
  [[ -n "$seg" ]] || continue
  grep -Eq -- '(^|[[:space:]])--only([[:space:]=]|$)' <<<"$seg" \
    || block "the full driver sweep — user-requested only; pass --only <driver>."
done < <({ printf '%s\n' "$stripped"; [[ -n "$inner" ]] && printf '%s\n' "$inner"; true; } | grep -oE 'run-all-drivers\.sh[^;&|]*' || true)
has "${W}npm[[:space:]]+(install|i|in|add)([[:space:]]+-[^[:space:];&|]+)*[[:space:]]+[^-[:space:];&|]" \
  && block "installing a new package — the user approves every new dependency."
has "${W}npx[[:space:]]+expo[[:space:]]+install([[:space:]]+-[^[:space:];&|]+)*[[:space:]]+[^-[:space:];&|]" \
  && block "installing a new package — the user approves every new dependency."
has "${W}(yarn|pnpm)[[:space:]]+add${E}" \
  && block "installing a new package — the user approves every new dependency."
exit 0
