import { execFileSync } from "node:child_process";
import {
  linkSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { join, posix } from "node:path";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const live = "refs/tags/swimsync-live";
const prefix = "refs/tags/";
const pattern = /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const bits = (v) => v.slice(1).split(".").map(Number);

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function state() {
  const refs = new Map(
    git(
      "ls-remote",
      "origin",
      "refs/heads/main",
      "refs/tags/v*",
      live,
      live + "^{}",
    )
      .split("\n")
      .map((row) => row.split("\t").reverse()),
  );
  const main = refs.get("refs/heads/main");
  check(main, "Missing remote main");
  const versions = [...refs.keys()]
    .filter((ref) => /^refs\/tags\/v\d/.test(ref) && !ref.endsWith("^{}"))
    .map((ref) => ref.slice(prefix.length));
  for (const v of versions) {
    check(
      pattern.test(v) && refs.has(prefix + v + "^{}"),
      "Invalid or inconsistent release tags",
    );
  }
  versions.sort((a, b) => {
    const [x, y, z] = bits(a),
      [i, j, k] = bits(b);
    return x - i || y - j || z - k;
  });
  for (const [index, version] of versions.entries()) {
    if (!index) {
      check(version === "v1.0.0", "Missing v1.0.0 baseline");
      continue;
    }
    const [a, b, c] = bits(versions[index - 1]);
    check(
      [`v${a}.${b}.${c + 1}`, `v${a}.${b + 1}.0`, `v${a + 1}.0.0`].includes(
        version,
      ),
      "Missing or inconsistent release history",
    );
  }
  const latest = versions.at(-1);
  const previous = refs.get(live) ?? null;
  const from = refs.get(live + "^{}");
  check(
    latest
      ? previous &&
          previous === refs.get(prefix + latest) &&
          from &&
          from === refs.get(prefix + latest + "^{}")
      : !previous,
    "Inconsistent live pointer",
  );
  const released = new Map(
    versions.map((v) => [refs.get(prefix + v + "^{}"), v]),
  );
  check(released.size === versions.length, "Duplicate release targets");
  const records = [];
  let prior = null;
  const dir = join(git("rev-parse", "--git-common-dir"), "swimsync-releases");
  for (const [sha, version] of released) {
    try {
      const saved = JSON.parse(
        readFileSync(join(dir, version + "-" + sha + ".json"), "utf8"),
      );
      check(
        saved.previous === prior &&
          saved.version === version &&
          saved.sha === sha,
        "Remote history disagrees with private release records",
      );
      records.push(saved);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      records.push({ version, sha, notes: "Unavailable in this clone" });
    }
    prior = refs.get(prefix + version);
  }
  return { main, latest, previous, from, released, records };
}

function functionSettings(sha) {
  const cfg = "supabase/config.toml";
  const settings = new Map();
  if (!sha || !git("ls-tree", sha, "--", cfg)) return settings;
  let name;
  for (const raw of git("show", sha + ":" + cfg).split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("["))
      name = line.match(/^\[functions\.([\w-]+)[.\]]/)?.[1];
    if (name) settings.set(name, (settings.get(name) ?? "") + line + "\n");
  }
  return settings;
}

function importedBy(sha, changed, result) {
  let imports;
  try {
    imports = git(
      "grep",
      "-zE",
      `["']\\.\\.?/`,
      sha,
      "--",
      "supabase/functions/**/*.ts",
    );
  } catch (error) {
    if (error.status === 1) return;
    throw error;
  }
  const callers = new Map();
  for (const line of imports.split("\n")) {
    const [key, code] = line.split("\0");
    const file = key.slice(sha.length + 1);
    if (!code || /\.test\.ts$|\/(test|bench|tests)\//.test(file)) continue;
    for (const [, specifier] of code.matchAll(/["'](\.\.?\/[^"']+)["']/g)) {
      const target = posix.join(posix.dirname(file), specifier);
      if (!callers.has(target)) callers.set(target, new Set());
      callers.get(target).add(file);
    }
  }
  for (const file of changed) {
    for (const caller of callers.get(file) ?? []) {
      changed.add(caller);
      const name = caller.split("/")[2];
      if (!name.startsWith("_")) result.add("function:" + name);
    }
  }
}

function surfaces(from, sha) {
  const paths = from
    ? git("diff", "--no-renames", "--name-only", "-z", from, sha)
    : git("ls-tree", "-rz", "--name-only", sha);
  const result = new Set();
  let shared = false;
  const changed = new Set();
  for (const path of paths.split("\0")) {
    if (/\.(md|test\.[jt]sx?)$|\/(__tests__|tests|test|bench)\//.test(path))
      continue;
    if (/^Swim(Sync|Chapter)Admin\//.test(path)) result.add("admin");
    if (/^Swim(Sync|Chapter)App\//.test(path)) result.add("app");
    if (/^supabase\/migrations\/.*\.sql$/.test(path)) result.add("database");
    if (path === "supabase/config.toml") {
      const before = functionSettings(from),
        after = functionSettings(sha);
      for (const name of new Set([...before.keys(), ...after.keys()])) {
        if (before.get(name) !== after.get(name))
          result.add("function:" + name);
      }
    }
    const fn = path.match(/^supabase\/functions\/([^/]+)\//)?.[1];
    if (fn && path.endsWith(".ts")) changed.add(path);
    if (fn === "_shared" && !shared) {
      shared = true;
      for (const name of git(
        "ls-tree",
        "-d",
        "--name-only",
        sha + ":supabase/functions",
      ).split("\n")) {
        if (!name.startsWith("_")) result.add("function:" + name);
      }
    } else if (fn && fn !== "_shared" && !path.endsWith(".sh"))
      result.add("function:" + fn);
  }
  if (from && !shared && changed.size) importedBy(sha, changed, result);
  return [...result].sort();
}

function plan(bump, sha, remote) {
  const { from, latest, previous } = remote;
  check(
    ["baseline", "patch", "minor", "major"].includes(bump),
    "Expected baseline, patch, minor or major",
  );
  check(
    git("rev-parse", "--is-shallow-repository") === "false",
    "Full history required",
  );
  if (remote.released.has(sha))
    return { skip: "already released", version: remote.released.get(sha) };
  let version = "v1.0.0";
  if (!from) {
    check(
      bump === "baseline" && sha === remote.main,
      "Explicit baseline at verified remote main required",
    );
  } else {
    check(bump !== "baseline", "Already initialised");
    git("merge-base", "--is-ancestor", from, sha);
    const [a, b, c] = bits(latest);
    version =
      "v" +
      (bump === "major"
        ? [a + 1, 0, 0]
        : bump === "minor"
          ? [a, b + 1, 0]
          : [a, b, c + 1]
      ).join(".");
    check(pattern.test(version), "Version overflow");
  }
  const affected = surfaces(from, sha);
  if (!affected.length) return { skip: "no product changes" };
  const required = new Set(affected);
  if (from) {
    const commits = git("rev-list", "--parents", from + ".." + sha);
    for (const row of commits.split("\n")) {
      const [commit, parent] = row.split(" ");
      if (parent === from && commit === sha) continue;
      for (const surface of surfaces(parent, commit)) required.add(surface);
    }
  }
  return { sha, previous, bump, version, surfaces: [...required].sort() };
}

function notes(p, proof, from) {
  const dir = join(git("rev-parse", "--git-common-dir"), "swimsync-releases");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, p.version + "-" + p.sha + ".json");
  const temp = path + "." + randomUUID();
  const { summary, guides, verified } = proof;
  const commits = git(
    "log",
    "--format=%h %s",
    ...(from ? [from + ".." + p.sha] : ["-1", p.sha]),
  ).split("\n");
  const record = { ...p, summary, guides, verified, commits };
  writeFileSync(
    temp,
    JSON.stringify(
      { ...record, preparedAt: new Date().toISOString() },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
  try {
    linkSync(temp, path);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const { preparedAt: _preparedAt, ...saved } = JSON.parse(
      readFileSync(path, "utf8"),
    );
    check(
      JSON.stringify(saved) === JSON.stringify(record),
      "Existing notes differ. Reconcile before retry.",
    );
  } finally {
    unlinkSync(temp);
  }
  return path;
}

function tag(p) {
  const body = [
    "object " + p.sha,
    "type commit",
    "tag " + p.version,
    "tagger " + git("var", "GIT_COMMITTER_IDENT"),
    "",
    p.version,
    "",
  ].join("\n");
  return execFileSync("git", ["mktag"], {
    input: body,
    encoding: "utf8",
  }).trim();
}

function release([action = "patch", file, ...extra]) {
  check(!git("rev-parse", "--show-prefix"), "Run from the repository root");
  if (action === "history") {
    check(!file, "Usage: release.mjs history");
    return state().records.reverse();
  }
  const publishing = action === "publish";
  check(
    !extra.length && (publishing ? file : !file),
    "Usage: release.mjs [baseline|patch|minor|major|publish proof.json]",
  );
  const proof = publishing ? JSON.parse(readFileSync(file, "utf8")) : null;
  check(
    git("remote", "get-url", "origin") ===
      git("remote", "get-url", "--push", "--all", "origin"),
    "Origin push and fetch destinations differ",
  );
  const remote = state();
  const sha = git("rev-parse", "HEAD");
  if (!publishing && action !== "baseline")
    git("merge-base", "--is-ancestor", remote.main, sha);
  if (publishing)
    check(
      proof.sha === sha && sha === remote.main,
      "Candidate must match HEAD and remote main",
    );
  const p = plan(publishing ? proof.bump : action, sha, remote);
  if (!publishing || p.skip) return p;
  check(
    p.previous === proof.previous && p.version === proof.version,
    "Stale preview or stale lease",
  );
  for (const surface of p.surfaces) {
    const v = proof.verified?.[surface];
    check(
      v?.sha === sha &&
        v.result === "live" &&
        typeof v.evidence === "string" &&
        v.evidence.trim(),
      "Missing live verification for " + surface,
    );
  }
  check(
    [proof.summary, proof.guides].every(
      (x) => typeof x === "string" && x.trim(),
    ),
    "Supply customer summary and guide impact",
  );
  const path = notes(p, proof, remote.from);
  const versionTag = tag(p);
  const now = state();
  check(
    now.main === sha && now.previous === p.previous,
    "Remote changed. Repeat verification.",
  );
  git(
    "push",
    "--atomic",
    "--no-follow-tags",
    "--force-with-lease=" + live + ":" + (p.previous ?? ""),
    "origin",
    versionTag + ":" + prefix + p.version,
    versionTag + ":" + live,
  );
  const after = state();
  check(
    after.main === sha &&
      after.previous === versionTag &&
      after.latest === p.version,
    "Remote changed after publication. Reconcile before continuing.",
  );
  return { ...p, notes: path };
}

try {
  console.log(JSON.stringify(release(process.argv.slice(2)), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
