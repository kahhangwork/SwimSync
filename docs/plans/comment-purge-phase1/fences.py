#!/usr/bin/env python3
"""Phase 1b/1c: extract comment lines from in-scope editable files.

Outputs (to argv[1] dir):
  comments.jsonl  one record per comment line: file, line, folder, lang, text, kind(prose|tool), fence, cites
  baseline.json   per-folder counts of prose / tool comment lines
"""
import hashlib, json, os, re, subprocess, sys

OUT = sys.argv[1]
SCOPE = {
    "SwimSyncApp": "SwimSyncApp/",
    "SwimSyncAdmin": "SwimSyncAdmin/",
    "functions": "supabase/functions/",
    "tests": "supabase/tests/",
    "drivers": ".claude/skills/run-ui-playwright/drivers/",
    "scripts": "scripts/",
    "hooks": ".claude/hooks/",
}
EXT = {".ts": "js", ".tsx": "js", ".js": "js", ".mjs": "js", ".cjs": "js", ".sql": "sql", ".sh": "sh"}
GENERATED = re.compile(r"(^|/)database\.types\.ts$|\.d\.ts$")
FENCE = re.compile(r"\b(do not|don.t|never|must not|deliberately|on purpose|intentional|DO NOT|NEVER|keep in sync|TWIN|load-bearing)\b")
CITE = re.compile(r"(?<!PRD )§7\.(\d+)(?![0-9])")
TOOL = re.compile(
    r"^(#!|eslint-|@ts-|ts-(ignore|expect-error|nocheck)|prettier-ignore|deno-lint|deno-fmt|sleep-ok|clock:|db-any|biome-|istanbul|c8 |"
    r"<reference|@jsx|@vitest-environment|@jest-environment|noinspection|shellcheck|fixture-id-ok|"
    r"date-ok|sg-date-ok|check-[a-z-]+(\.sh)?:)")


def js_comments(src):
    """Yield (line_no, text) for each line a comment occupies. Skips strings/templates."""
    i, n, line = 0, len(src), 1
    stack = []  # template-literal brace depth stack
    while i < n:
        c = src[i]
        if c == "\n":
            line += 1; i += 1; continue
        if c in "'\"":
            q = c; i += 1
            while i < n and src[i] != q and src[i] != "\n":
                i += 2 if src[i] == "\\" else 1
            i += 1; continue
        if c == "`":
            i += 1
            while i < n:
                if src[i] == "\\": i += 2; continue
                if src[i] == "\n": line += 1
                if src[i] == "`": i += 1; break
                if src[i] == "$" and i + 1 < n and src[i + 1] == "{":
                    stack.append(0); i += 2; break
                i += 1
            continue
        if stack and c == "{":
            stack[-1] += 1; i += 1; continue
        if stack and c == "}":
            if stack[-1] == 0:
                stack.pop(); i += 1
                # resume template
                while i < n:
                    if src[i] == "\\": i += 2; continue
                    if src[i] == "\n": line += 1
                    if src[i] == "`": i += 1; break
                    if src[i] == "$" and i + 1 < n and src[i + 1] == "{":
                        stack.append(0); i += 2; break
                    i += 1
                continue
            stack[-1] -= 1; i += 1; continue
        if c == "/" and i + 1 < n and src[i + 1] == "/":
            j = src.find("\n", i); j = n if j < 0 else j
            yield line, src[i + 2:j].strip()
            i = j; continue
        if c == "/" and i + 1 < n and src[i + 1] == "*":
            j = src.find("*/", i + 2); j = n if j < 0 else j
            body = src[i + 2:j]
            for k, part in enumerate(body.split("\n")):
                t = part.strip().lstrip("*").strip()
                if t:
                    yield line + k, t
            line += body.count("\n"); i = j + 2; continue
        i += 1


def sql_comments(src):
    i, n, line = 0, len(src), 1
    while i < n:
        c = src[i]
        if c == "\n": line += 1; i += 1; continue
        if c == "'":
            i += 1
            while i < n:
                if src[i] == "\n": line += 1
                if src[i] == "'":
                    if i + 1 < n and src[i + 1] == "'": i += 2; continue
                    i += 1; break
                i += 1
            continue
        if c == "-" and i + 1 < n and src[i + 1] == "-":
            j = src.find("\n", i); j = n if j < 0 else j
            t = src[i + 2:j].strip()
            if t: yield line, t
            i = j; continue
        if c == "/" and i + 1 < n and src[i + 1] == "*":
            depth, j = 1, i + 2
            while j < n and depth:
                if src.startswith("/*", j): depth += 1; j += 2
                elif src.startswith("*/", j): depth -= 1; j += 2
                else: j += 1
            body = src[i + 2:j - 2]
            for k, part in enumerate(body.split("\n")):
                t = part.strip().lstrip("*").strip()
                if t: yield line + k, t
            line += body.count("\n"); i = j; continue
        i += 1


def sh_comments(src):
    heredoc = None
    for ln, raw in enumerate(src.split("\n"), 1):
        if heredoc:
            if raw.strip() == heredoc: heredoc = None
            continue
        m = re.search(r"<<-?\s*['\"]?(\w+)['\"]?", raw)
        s = raw.lstrip()
        if ln == 1 and s.startswith("#!"):
            yield ln, s; continue
        if s.startswith("#"):
            t = s.lstrip("#").strip()
            if t: yield ln, t
        else:
            q = None
            for k, ch in enumerate(raw):
                if q:
                    if ch == q: q = None
                elif ch in "'\"": q = ch
                elif ch == "#" and k > 0 and raw[k - 1] in " \t":
                    t = raw[k + 1:].strip()
                    if t: yield ln, t
                    break
        if m: heredoc = m.group(1)


def main():
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    files = subprocess.check_output(["git", "ls-files", *SCOPE.values()], text=True).split()
    base = {k: {"prose": 0, "tool": 0, "files": 0} for k in SCOPE}
    recs = []
    for f in files:
        ext = os.path.splitext(f)[1]
        if ext not in EXT or GENERATED.search(f): continue
        folder = next(k for k, p in SCOPE.items() if f.startswith(p))
        lang = EXT[ext]
        src = open(f, encoding="utf-8", errors="replace").read()
        gen = {"js": js_comments, "sql": sql_comments, "sh": sh_comments}[lang]
        base[folder]["files"] += 1
        for ln, t in gen(src):
            kind = "tool" if (TOOL.match(t) or (lang == "sh" and t.startswith("#!"))) else "prose"
            base[folder][kind] += 1
            fence = bool(FENCE.search(t))
            cites = sorted({int(x) for x in CITE.findall(t)})
            recs.append({"file": f, "line": ln, "folder": folder, "lang": lang, "text": t,
                         "kind": kind, "fence": fence, "cites": cites})
    # key: file + hash of normalised text (Phase 1b), never file:line
    for r in recs:
        norm = re.sub(r"\s+", " ", r["text"]).strip().lower()
        r["key"] = r["file"] + "#" + hashlib.sha1(norm.encode()).hexdigest()[:10]
    with open(os.path.join(OUT, "comments.jsonl"), "w") as fh:
        for r in recs: fh.write(json.dumps(r) + "\n")
    tot = {"prose": sum(v["prose"] for v in base.values()), "tool": sum(v["tool"] for v in base.values())}
    json.dump({"sha": sha, "folders": base, "total": tot}, open(os.path.join(OUT, "baseline.json"), "w"), indent=1)
    fences = [r for r in recs if r["kind"] == "prose" and (r["fence"] or r["cites"])]
    by = {}
    for r in fences:
        by.setdefault(r["folder"], [0, 0, 0])
        by[r["folder"]][0] += r["fence"]; by[r["folder"]][1] += bool(r["cites"]) and not r["fence"]; by[r["folder"]][2] += 1
    print("sha", sha[:8]); print(json.dumps(base, indent=0)); print("total", tot)
    print("fence-regex / cite-only / union per folder:", by)
    print("union", len(fences), "unique keys", len({r["key"] for r in fences}))


main()
