#!/usr/bin/env bash
set -Eeuo pipefail

[[ "${SWIMSYNC_UNATTENDED:-}" == 1 ]] || { cat >/dev/null; exit 0; }
trap 'echo "Blocked (SWIMSYNC_UNATTENDED): the fence hook itself failed, so it refuses." >&2; exit 2' ERR

block() {
  echo "Blocked (SWIMSYNC_UNATTENDED): $1 The overnight loop stops this item and logs it for the user (WORKFLOW_IMPROVEMENT_PLAN Unit 4)." >&2
  exit 2
}

cmd="$(jq -r '.tool_input.command // empty')"

unheredoc="$(printf '%s' "$cmd" | perl "$(dirname "$0")/shell-command-text.pl")"
stripped="$(printf '%s' "$unheredoc" | perl -0777 -pe 's/\x27[^\x27]*\x27//g; s/"(?:[^"\\]|\\.)*"//g')"
held="$(printf '%s' "$unheredoc" | perl -0777 -pe 's/\x27[^\x27]*\x27/Q/g; s/"(?:[^"\\]|\\.)*"/Q/g')"

m() {
  local rc=0
  printf '%s\n' "$2" | grep -E -- "$1" >/dev/null || rc=$?
  [[ $rc == 0 || $rc == 1 ]] || block "a fence pattern failed to run (exit $rc)."
  return "$rc"
}

W='(^|[[:space:];&|(/])'
E='([[:space:];&|)<>]|$)'
A='([[:space:]]+[^;&|<>[:space:]]+)*[[:space:]]+'
inner=""
if m "${W}((ba|z|da)?sh[[:space:]]+-[[:alpha:]]*c|eval)([[:space:]]|\$)" "$stripped" || m '\$\(|`' "$unheredoc"; then
  inner="$(printf '%s' "$unheredoc" | tr -d "\"'" | sed 's/\$(/; /g; s/`/; /g')"
fi

has() { m "$1" "$stripped" && return 0; [[ -n "$inner" ]] && m "$1" "$inner"; }
hasq() { m "$1" "$held" && return 0; [[ -n "$inner" ]] && m "$1" "$inner"; }

has "${W}git${A}push${E}" \
  && block "git push — only the user ships, in the morning, through /deploy."
has "${W}git${A}(commit|merge|rebase|am|cherry-pick)[^;&|]*[[:space:]](--no-verify|-[[:alpha:]]*n[[:alpha:]]*)${E}" \
  && block "skipping the pre-commit hook — it runs the scope check while unattended."
has "${W}git[^;&|]*core\.hooksPath" \
  && block "changing core.hooksPath — it turns off the pre-commit scope check."
has "require-deploy-skill\.sh[^;&|]*[[:space:]]mark${E}" \
  && block "the deploy hook's mark — only /deploy runs it (§7.409)."
has "${W}supabase[^;&|]*[[:space:]](--remote|--linked|--db-url|--project-ref)([[:space:]=]|\$)" \
  && block "a supabase command aimed at the cloud project."
has "${W}supabase${A}(functions[[:space:]]+(deploy|delete|download)|db[[:space:]]+push|config[[:space:]]+push|link|unlink|secrets|storage|branches|projects|orgs|backups|domains|sso|postgres-config|ssl-enforcement|network-bans|network-restrictions|encryption|snippets|vanity-subdomains|login)${E}" \
  && block "a supabase command that acts on the cloud project."
m "prod-query-ro\.sh" "$cmd"$'\n'"$unheredoc" \
  && block "reading production."
has "${W}vercel${E}" \
  && block "the vercel CLI."
has "${W}(wrangler2?|opennextjs-cloudflare|@opennextjs/cloudflare)(@[^[:space:];&|]*)?${E}" \
  && block "the Cloudflare CLI."
has "${W}gh${A}(workflow[[:space:]]+run|run[[:space:]]+rerun)${E}" \
  && block "dispatching or re-running CI — the nightly runs only on the user's word."
segs="$({ printf '%s\n' "$stripped"; [[ -z "$inner" ]] || printf '%s\n' "$inner"; } | grep -oE 'run-all-drivers\.sh[^;&|]*' || true)"
while IFS= read -r seg; do
  [[ -n "$seg" ]] || continue
  { m '(^|[[:space:]])--only([[:space:]]+|=)[[:alnum:]_]' "$seg" \
    && ! m '(^|[[:space:]])--only([[:space:]]*$|[[:space:]]+[^[:alnum:]_]|=([^[:alnum:]_]|$))' "$seg"; } \
    || block "the full driver sweep — user-requested only; pass --only <driver>, unquoted and not from a variable."
done < <(printf '%s\n' "$segs")
hasq "${W}npm${A}(install|i|in|add)([[:space:]]+-[^[:space:];&|<>]+)*[[:space:]]+[^-[:space:];&|<>]" \
  && block "installing a new package — the user approves every new dependency."
hasq "${W}npx[[:space:]]+expo[[:space:]]+install([[:space:]]+-[^[:space:];&|<>]+)*[[:space:]]+[^-[:space:];&|<>]" \
  && block "installing a new package — the user approves every new dependency."
hasq "${W}(yarn|pnpm)[[:space:]]+add${E}" \
  && block "installing a new package — the user approves every new dependency."
exit 0
