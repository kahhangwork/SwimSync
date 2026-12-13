#!/usr/bin/env python3
"""Generate docs/plans/{GOTCHA,FENCE}_TRIAGE.{md,json} from the Phase 1 scratch data."""
import collections, json, re, sys
sys.path.insert(0, ".")
from fam import FAM

D = sys.argv[1]           # scratch dir
OUT = sys.argv[2]         # repo docs/plans
SHA = json.load(open(f"{D}/baseline.json"))["sha"][:8]
TITLE = {f: t for f, t, _ in FAM}
import os
_rows = f"{D}/rows.json" if os.path.exists(f"{D}/rows.json") else None
R = sorted(json.load(open(_rows)) if _rows else json.load(open(f"{OUT}/GOTCHA_TRIAGE.json"))["rows"],
           key=lambda r: r["section"])
BY_SEC = {r["section"]: r for r in R}


def cell(s, n=None):
    s = re.sub(r"\s+", " ", str(s or "")).replace("|", "\\|").strip()
    return s if n is None or len(s) <= n else s[: n - 1] + "…"


# ---------------- GOTCHA_TRIAGE ----------------
fams = collections.defaultdict(list)
for r in R:
    fams[r["family"]].append(r)

g = []
g.append("# Gotcha triage — Phase 1 of `COMMENT_PURGE_PLAN.md`\n")
g.append(f"_Generated 2026-12-13 at `{SHA}`. One row per `docs/GOTCHAS.md` entry (415/415). "
         "Full rows, incl. untruncated checks and evidence: `GOTCHA_TRIAGE.json`._\n")
st = collections.Counter(r["status"] for r in R)
rg = collections.Counter(r["rung"] for r in R)
dbp = [r["section"] for r in R if "needs DB proof" in (r.get("note") or "")]
g.append("## Totals\n")
g.append(f"- **Status:** live {st['live']} · already-enforced {st['already-enforced']} · "
         f"fixed-and-obsolete {st['fixed-and-obsolete']}")
g.append(f"- **Rung:** 1 architecture {rg[1]} · 2 types {rg[2]} · 3 lint/CI {rg[3]} · 4 test {rg[4]} · "
         f"5 feature map {rg[5]}")
g.append(f"- **Classes:** {len({r['class_id'] for r in R})} raw class ids → {len(fams)} families (below).")
g.append(f"- **Live pending a DB proof: {len(dbp)}.** A pgTAP / Deno run may show an existing test already "
         "enforces these; sub-agents were barred from the DB (R2-10), so they stay **live** until the "
         "orchestrator proves them red, one at a time, in Phase 3 when the family's check is written.")
g.append("")
g.append("**How status was proven (RISK 2).** `already-enforced` = the named check was run against the past "
         "mistake on 2026-12-13 in an isolated worktree and went red (command + output in the JSON). "
         "`fixed-and-obsolete` = a `git grep` for the guarded construct is empty. Anything else is `live`.\n")

g.append("## Obsolete billing / grant / date rows — user's yes required\n")
g.append("| § | Title | Evidence (grep) | User |\n|---|---|---|---|")
for r in R:
    if r["needs_user_yes"]:
        g.append(f"| {r['section']} | {cell(r['title'])} | `{cell(r['evidence_command'], 140)}` → {cell(r['evidence_output'], 80)} | {cell(r.get('user_yes') or 'pending')} |")
g.append("\nOther obsolete rows (no yes needed): " +
         ", ".join(f"§7.{r['section']}" for r in R if r["status"] == "fixed-and-obsolete" and not r["needs_user_yes"]) + "\n")

g.append("## Class summary — review this before Phase 3\n")
g.append("| Family | Rows | live / enforced / obsolete | Rungs 1-2-3-4-5 | Top raw classes | Sections |")
g.append("|---|---|---|---|---|---|")
for f in sorted(fams):
    rs = fams[f]
    s = collections.Counter(r["status"] for r in rs)
    k = collections.Counter(r["rung"] for r in rs)
    top = ", ".join(f"{c} ({n})" for c, n in collections.Counter(r["class_id"] for r in rs).most_common(3))
    g.append(f"| **{f}** {TITLE[f]} | {len(rs)} | {s['live']} / {s['already-enforced']} / {s['fixed-and-obsolete']} | "
             f"{'-'.join(str(k[i]) for i in range(1, 6))} | {top} | {', '.join(str(r['section']) for r in rs)} |")
g.append("")

for f in sorted(fams):
    rs = fams[f]
    g.append(f"## {f} — {TITLE[f]} ({len(rs)})\n")
    g.append("| § | Title | Status | Rung | Proposed check | Past mistake | Cites | Class |")
    g.append("|---|---|---|---|---|---|---|---|")
    for r in rs:
        g.append(f"| {r['section']} | {cell(r['title'], 90)} | {r['status']} | {r['rung']} | "
                 f"{cell(r['proposed_check'], 260)} | {cell(r['past_mistake'], 90)} | {r['cite_count']} | {r['class_id']} |")
    g.append("")
open(f"{OUT}/GOTCHA_TRIAGE.md", "w").write("\n".join(g) + "\n")
json.dump({"sha": SHA, "rows": R}, open(f"{OUT}/GOTCHA_TRIAGE.json", "w"), indent=1, ensure_ascii=False)

# ---------------- FENCE_TRIAGE ----------------
B = json.load(open(f"{D}/fence_blocks.json"))
KC = {"billing-guard": ("F08", 4), "sg-date": ("F01", 3), "grants-rls": ("F04", 4), "driver-wait": ("F12", 3),
      "rn-web": ("F14", 3), "twin-sync": ("F09", 4), "test-proof": ("F11", 4),
      "tenant-scope": ("R1", 4), "null-empty": ("R2", 5), "ordering": ("R3", 5), "other": ("R4", 5)}
RTITLE = {"R1": "Uncited: tenant scoping", "R2": "Uncited: null / empty handling",
          "R3": "Uncited: ordering / sequencing", "R4": "Uncited: rationale (why-comment, no rule keyword)"}
fam_rung = {f: collections.Counter(r["rung"] for r in rs).most_common(1)[0][0] for f, rs in fams.items()}
for b in B:
    if b["cites"]:
        cf = collections.Counter(BY_SEC[s]["family"] for s in b["cites"] if s in BY_SEC)
        b["family"] = cf.most_common(1)[0][0] if cf else "R4"
        b["rung"] = fam_rung.get(b["family"], 5)
        b["source"] = "cited"
    else:
        b["family"], b["rung"] = KC[b["kclass"]]
        b["source"] = "keyword:" + b["kclass"]
    b["status"] = "open"
FT = {**TITLE, **RTITLE}
fb = collections.defaultdict(list)
for b in B:
    fb[b["family"]].append(b)
folders = ["SwimSyncApp", "SwimSyncAdmin", "functions", "tests", "drivers", "scripts", "hooks"]

h = []
h.append("# Fence-comment triage — Phase 1b of `COMMENT_PURGE_PLAN.md`\n")
h.append(f"_Generated 2026-12-13 at `{SHA}`. Every block is `open`. Full list (one entry per block: key, file, "
         "start line at this sha, family, rung, source, text): `FENCE_TRIAGE.json`._\n")
h.append("## What was collected\n")
nl = sum(b["fence_lines"] for b in B)
h.append(f"- **{nl} fence lines** — prose comment lines matching the plan's fence regex OR citing a gotcha "
         "`§7.N` (never `PRD §7.N`). Comments found by a string-aware scanner (TS/JS/SQL/shell), not a line grep.")
h.append(f"- Grouped into **{len(B)} blocks** (contiguous comment lines in one file); "
         f"{sum(1 for b in B if b['cites'])} cite a gotcha, {sum(1 for b in B if not b['cites'])} do not.")
h.append("- **Key** = `file#sha1(normalised block text)[:10]`; per-line keys are kept too. Never `file:line`.")
h.append("- **Family:** a cited block takes the family of the gotcha(s) it cites; an uncited block is classed by "
         "keyword (`R1`–`R4` where no gotcha family fits). **Rung** is the family's modal rung.\n")
h.append("## Closing rule (unchanged from the plan)\n")
h.append("A block is `closed` only when a check exists and was shown red on a violation, it moved to a feature "
         "map, or the user marked its class \"restates the code\". Close by class with a 5-row audit sample "
         "(below), never row by row.\n")
h.append("## Class × folder\n")
h.append("| Family | Blocks | Lines | Rung | " + " | ".join(folders) + " |")
h.append("|---|---|---|---|" + "---|" * len(folders))
for f in sorted(fb, key=lambda x: -len(fb[x])):
    bs = fb[f]
    c = collections.Counter(b["folder"] for b in bs)
    h.append(f"| **{f}** {FT[f]} | {len(bs)} | {sum(b['fence_lines'] for b in bs)} | {bs[0]['rung']} | " +
             " | ".join(str(c[x]) for x in folders) + " |")
h.append("")
h.append("## Audit samples — 5 blocks per family\n")
for f in sorted(fb, key=lambda x: -len(fb[x])):
    bs = sorted(fb[f], key=lambda b: b["bkey"])  # deterministic, spread by hash
    step = max(1, len(bs) // 5)
    h.append(f"### {f} — {FT[f]} ({len(bs)})\n")
    for b in bs[::step][:5]:
        h.append(f"- `{b['file']}:{b['start']}` — {cell(b['text'], 220)}")
    h.append("")
open(f"{OUT}/FENCE_TRIAGE.md", "w").write("\n".join(h) + "\n")
with open(f"{OUT}/FENCE_TRIAGE.json", "w") as fh:
    fh.write('{"sha": "%s", "blocks": [\n' % SHA)
    fh.write(",\n".join(json.dumps({**{k: b[k] for k in ("bkey", "file", "start", "end", "fence_lines", "cites",
             "family", "rung", "source", "status")}, "line_keys": [k.split("#")[1] for k in b["keys"]],
             "text": cell(b["text"], 200)}, ensure_ascii=False, separators=(",", ":")) for b in B))
    fh.write("\n]}\n")
print("ok", len(R), "rows;", len(B), "blocks")
