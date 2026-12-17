#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

usage() {
  echo "usage: scripts/codex-review.sh [--allow-data] [<base>]   (base: origin/main)"
  echo "exit: 0 reviewed · 2 bad call or nothing to review · 3 no codex · 4 codex gave no review · 5 personal data in the change"
}

ALLOW_DATA=0 BASE=""
for arg in "$@"; do
  case "$arg" in
    --allow-data) ALLOW_DATA=1 ;;
    -h|--help) usage; exit 0 ;;
    -*) usage >&2; exit 2 ;;
    *) [[ -z "$BASE" ]] || { usage >&2; exit 2; }; BASE="$arg" ;;
  esac
done
BASE="${BASE:-origin/main}"

command -v codex >/dev/null 2>&1 || { echo "codex-review: codex is not installed — use the fresh-agent fallback" >&2; exit 3; }
STATUS="$(codex login status 2>&1 || true)"
[[ "$STATUS" == *"Logged in"* ]] || { echo "codex-review: codex is not signed in — use the fresh-agent fallback" >&2; exit 3; }
git rev-parse --verify --quiet "$BASE^{commit}" >/dev/null || { echo "codex-review: unknown base '$BASE'" >&2; exit 2; }
FROM="$(git merge-base "$BASE" HEAD)" || { echo "codex-review: '$BASE' and HEAD share no commit" >&2; exit 2; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

git diff --no-ext-diff --no-color --src-prefix=a/ --dst-prefix=b/ -U0 "$FROM" >"$WORK/diff"
git ls-files --others --exclude-standard -z >"$WORK/untracked"
[[ -s "$WORK/diff" || -s "$WORK/untracked" ]] || { echo "codex-review: nothing changed since $FROM" >&2; exit 2; }

HALF="$(comm -12 <(git diff --cached --name-only | sort) <(git diff --name-only | sort))"
[[ -z "$HALF" ]] || { echo "codex-review: staged and unstaged versions differ, so the review would not see what gets committed — git add or unstage:" >&2; echo "$HALF" >&2; exit 2; }

if ((!ALLOW_DATA)); then
  git diff --no-ext-diff --no-renames --name-only -z "$FROM" >"$WORK/names"
  HITS="$(perl -e '
    my $email = qr/[A-Za-z0-9._%+-]+\@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
    my $phone = qr/(?<![0-9])(?:(?:00)?65[ -]?)?[689][0-9]{3}[ -]{0,2}[0-9]{4}(?![0-9])/;
    sub personal { my $t = shift; return 1 if $t =~ $email; $t =~ s/\b(?=[0-9]*[a-f])[0-9a-f]{16,}\b//g; return $t =~ $phone }
    sub name_hit { my $f = shift; print "    a file name in ", ($f =~ m{^(.*)/} && !personal($1) ? $1 : "the repository root"), "\n" if personal($f) }
    sub shown { my $f = shift; return personal($f) ? "(name withheld)" : $f }
    my ($diff, $untracked, $names) = @ARGV;
    my ($file, $old, $line, $gone, $header) = ("", "", 0, 0, 0);
    open(my $d, "<", $diff) or die "$diff: $!";
    while (<$d>) {
      if (/^diff --git /) { $header = 1; next }
      if ($header && /^--- (?:a\/)?(.*)$/) { $old = $1; next }
      if ($header && /^\+\+\+ (?:b\/)?(.*)$/) { $file = $1; next }
      if (/^@@ -(\d+)\S* \+(\d+)/) { $header = 0; $gone = $1; $line = $2; next }
      next if $header;
      if (/^-/) {
        print "    ", shown($old), ":$gone (removed)\n" if personal(substr($_, 1));
        $gone++;
        next;
      }
      next unless /^\+/;
      print "    ", shown($file), ":$line\n" if personal(substr($_, 1));
      $line++;
    }
    open(my $u, "<", $untracked) or die "$untracked: $!";
    local $/ = "\0";
    open(my $n, "<", $names) or die "$names: $!";
    while (<$n>) { chomp; name_hit($_) }
    my @files = <$u>;
    chomp @files;
    $/ = "\n";
    for my $f (@files) {
      name_hit($f);
      next if -l $f || !-f $f;
      open(my $h, "<", $f) or die "$f: $!";
      while (<$h>) { print "    ", shown($f), ":$.\n" if personal($_) }
      close $h;
    }
  ' "$WORK/diff" "$WORK/untracked" "$WORK/names")"
  if [[ -n "$HITS" ]]; then
    echo "codex-review: an added or removed line, or a changed file name, holds an email or a Singapore phone number, and the review goes to OpenAI:" >&2
    echo "$HITS" >&2
    echo "  Take it out of the change, or pass --allow-data once you have read each line and none is a real person's." >&2
    exit 5
  fi
fi

TRAPS="$(scripts/check-feature-maps.sh --show "$FROM")" || { echo "codex-review: check-feature-maps.sh --show failed" >&2; exit 2; }

RC=0
codex exec -s read-only --ephemeral -o "$WORK/review" - >/dev/null 2>"$WORK/log" <<PROMPT || RC=$?
Review the change in \`git diff $FROM\`, plus any untracked file in \`git status --short\`. SwimSync is a live attendance and billing app: real coaches, parents and money.

Goal: find what would go wrong for them, or for the next developer, if this shipped today. Go wherever in the repository the question takes you and judge for yourself what matters. A suspicion you cannot prove is welcome: say it is unproven.

CLAUDE.md holds the project's rules. Past traps near these files, as background and not a checklist:
$TRAPS

Two limits: leave .env files closed, and stay inside this repository.

A script reads your reply. Start each finding on its own line as: P1 path/to/file:12 what is wrong (P1 worst, P3 least), then how to see it fail. With nothing to report, write NO FINDINGS. If you read the whole change, end with the line REVIEW COMPLETE; if you could not, say why instead.
PROMPT

no_review() {
  echo "codex-review: $1 — this is NOT a clean review" >&2
  tail -n 40 "$WORK/log" >&2
  [[ ! -s "$WORK/review" ]] || { echo "--- what codex replied" >&2; cat "$WORK/review" >&2; }
  exit 4
}
((RC == 0)) || no_review "codex exited $RC"
[[ -s "$WORK/review" ]] || no_review "codex replied with nothing"
REPLY_TEXT="$(tr -d '[:space:].*`' <"$WORK/review")"
[[ "$(grep -v '^[[:space:]]*$' "$WORK/review" | tail -1 | tr -d '[:space:].*`')" == REVIEWCOMPLETE ]] || no_review "the reply does not end with REVIEW COMPLETE"
if [[ "$REPLY_TEXT" != "NOFINDINGSREVIEWCOMPLETE" ]]; then
  grep -qE '^[^A-Za-z0-9]*([0-9]+[.)][^A-Za-z0-9]*)?P[123][^A-Za-z0-9]+[^[:space:]]+:[0-9]+' "$WORK/review" \
    || no_review "the reply is neither NO FINDINGS nor a P1/P2/P3 list with file:line"
fi

MODEL="$(sed -nE 's/^(model|reasoning effort): /\1 /p' "$WORK/log" | head -2 | paste -sd, - | sed 's/,/, /')"
echo "codex-review: ${MODEL:-model not reported} · reviewed since $(git rev-parse --short "$FROM")"
cat "$WORK/review"
echo
