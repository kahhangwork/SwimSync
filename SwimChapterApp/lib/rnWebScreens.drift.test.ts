import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");
const SCAN = ["app", "features", "components"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
}

const FILES = SCAN.flatMap((d) => sourceFiles(join(ROOT, d))).map((f) => ({
  path: relative(ROOT, f),
  src: readFileSync(f, "utf8"),
}));

function closeOf(src: string, open: number): number {
  const pair: Record<string, string> = { "(": ")", "{": "}", "[": "]" };
  const stack: string[] = [];
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c in pair) stack.push(pair[c]);
    else if (c === stack[stack.length - 1]) {
      stack.pop();
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

function tagEnd(src: string, from: number): number {
  let depth = 0;
  let quote = "";
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"') quote = c;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0 && src[i - 1] !== "=") return i + 1;
  }
  return -1;
}

describe("§7.9 — a horizontal ScrollView on RN-web keeps its chips their natural size", () => {
  const tags = FILES.flatMap(({ path, src }) =>
    [...src.matchAll(/<ScrollView\b/g)].map((m) => ({ path, tag: src.slice(m.index!, tagEnd(src, m.index!)) })),
  ).filter(({ tag }) => /\bhorizontal\b/.test(tag));

  it("finds the horizontal ScrollViews it guards", () => {
    expect(tags.length).toBeGreaterThanOrEqual(1);
  });

  it("each has className flex-grow-0 and contentContainerClassName items-start", () => {
    const offenders = tags
      .filter(
        ({ tag }) =>
          !/\bclassName="[^"]*\bflex-grow-0\b/.test(tag) ||
          !/contentContainerClassName="[^"]*\bitems-start\b/.test(tag),
      )
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });
});

describe("§7.64 — a screen identified by a search param reloads when the param changes", () => {
  const ROBOTS_META_ONLY: Record<string, number> = {
    "features/public-invoice/domain/usePublicInvoice.ts": 1,
    "features/public-package/domain/usePublicPackage.ts": 1,
  };
  const paramFiles = FILES.filter(({ src }) => /\buseLocalSearchParams\b/.test(src));
  const mountOnly = paramFiles.map(({ path, src }) => {
    let n = 0;
    for (const m of src.matchAll(/\buseEffect\(/g)) {
      const close = closeOf(src, m.index! + "useEffect".length);
      if (close > 0 && /,\s*\[\s*\]\s*$/.test(src.slice(m.index!, close))) n++;
    }
    return { path, n };
  });

  it("finds the screens that read search params", () => {
    expect(paramFiles.length).toBeGreaterThanOrEqual(10);
  });

  it("no useEffect(…, []) in a file that calls useLocalSearchParams — depend on the params or use useFocusEffect", () => {
    const offenders = mountOnly
      .filter(({ path, n }) => n > (ROBOTS_META_ONLY[path] ?? 0))
      .map(({ path, n }) => `${path}: ${n}`);
    expect(offenders).toEqual([]);
  });

  it("each file it allows still has exactly that many, and each is the noindex meta tag", () => {
    for (const [path, n] of Object.entries(ROBOTS_META_ONLY)) {
      expect(mountOnly.find((f) => f.path === path)?.n).toBe(n);
      expect(FILES.find((f) => f.path === path)!.src).toContain('meta.content = "noindex"');
    }
  });
});

describe("§7.366 — RootLayout renders <Stack/> from the first frame", () => {
  const src = FILES.find((f) => f.path === "app/_layout.tsx")!.src;
  const start = src.indexOf("export default function RootLayout()");
  const open = src.indexOf("{", start);
  const body = src.slice(open, closeOf(src, open) + 1);

  function topLevelReturns(b: string): number {
    let depth = 0;
    let n = 0;
    for (let i = 0; i < b.length; i++) {
      const c = b[i];
      if (c === "{" || c === "(" || c === "[") depth++;
      else if (c === "}" || c === ")" || c === "]") depth--;
      else if (depth === 1 && /\breturn\b/.test(b.slice(i, i + 6)) && !/\w/.test(b[i - 1])) n++;
    }
    return n;
  }

  it("finds the RootLayout body", () => {
    expect(start).toBeGreaterThan(0);
    expect(body).toContain("<Stack");
  });

  it("has exactly one top-level return — no early null or splash before the navigator mounts", () => {
    expect(topLevelReturns(body)).toBe(1);
  });

  it("does not load fonts in RootLayout — fonts load in a sibling hook", () => {
    expect(src).not.toMatch(/\buseFonts\b|from "expo-font"/);
  });
});

describe("§7.19 — the app routes on which extension rows exist, never on the role enum", () => {
  const ROUTER = "lib/landing.ts";
  const all = [...SCAN, "lib", "store"].flatMap((d) => sourceFiles(join(ROOT, d))).map((f) => ({
    path: relative(ROOT, f),
    src: readFileSync(f, "utf8"),
  }));
  const comparisons = all.flatMap(({ path, src }) =>
    [...src.matchAll(/\brole\s*[!=]==\s*"(coach|parent)"|"(coach|parent)"\s*[!=]==\s*[\w.?]*\brole\b/g)].map(() => path),
  );

  it("finds the routing it guards in lib/landing.ts", () => {
    expect(comparisons.filter((p) => p === ROUTER).length).toBeGreaterThanOrEqual(2);
  });

  it("no file but lib/landing.ts compares a role to coach or parent — use landingFor()", () => {
    expect(comparisons.filter((p) => p !== ROUTER)).toEqual([]);
  });
});

describe("§7.254 — a full web load on the user's own screen is not replaced by the landing tab", () => {
  const src = FILES.find((f) => f.path === "app/_layout.tsx")!.src;
  const replaces = src.split("\n").filter((l) => /router\.replace\(landing\.route\)/.test(l));

  it("finds the landing redirect", () => {
    expect(replaces.length).toBeGreaterThanOrEqual(1);
  });

  it("every router.replace(landing.route) is skipped when isInsideLanding says the path is the user's own", () => {
    expect(replaces.filter((l) => !/if \(!onOwnScreen\)/.test(l))).toEqual([]);
    expect(src).toMatch(/const onOwnScreen =[^;]*isInsideLanding\(window\.location\.pathname, landing\.route\)/);
  });
});

describe("§7.274 — a replace to the auth screen already showing is skipped", () => {
  const src = FILES.find((f) => f.path === "app/_layout.tsx")!.src;
  const guard = /function showAuthScreen\([^)]*\)[^{]*\{\s*const path = currentPath\(\);\s*if \(path !== null && [^;]*=== href\.replace\("\/\(auth\)", ""\)\) return;\s*router\.replace\(href\);\s*\}/;

  it("showAuthScreen returns before router.replace when the path is already the target", () => {
    expect(src).toMatch(guard);
  });

  it("no direct router.replace to the recovery or invite screen — go through showAuthScreen", () => {
    expect(src.match(/router\.replace\("\/\(auth\)\/(reset-password|accept-invite)"\)/g) ?? []).toEqual([]);
    expect((src.match(/showAuthScreen\("\/\(auth\)\/(reset-password|accept-invite)"\)/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
});

describe("§7.367 — a role=button control a driver presses is never disabled", () => {
  const DRIVERS = join(ROOT, "..", ".claude", "skills", "run-ui-playwright", "drivers");
  const driverText = readdirSync(DRIVERS)
    .filter((n) => n.endsWith(".mjs"))
    .map((n) => readFileSync(join(DRIVERS, n), "utf8"))
    .join("\n");
  const tags = FILES.flatMap(({ path, src }) =>
    [...src.matchAll(/<[A-Z][\w.]*\b/g)].map((m) => ({ path, tag: src.slice(m.index!, tagEnd(src, m.index!)) })),
  );
  const roleButtons = tags.filter(({ tag }) => /accessibilityRole="button"/.test(tag));
  const pressed = roleButtons
    .map((t) => ({ ...t, id: /testID="([^"]+)"/.exec(t.tag)?.[1] }))
    .filter((t): t is typeof t & { id: string } => !!t.id && driverText.includes(`"${t.id}"`));

  it("finds the role=button controls and the ones drivers press", () => {
    expect(roleButtons.length).toBeGreaterThanOrEqual(20);
    expect(pressed.length).toBeGreaterThanOrEqual(1);
  });

  const WAITED_FOR = ["lesson-save"];

  it("none of them takes `disabled` — RN-web renders <button disabled>, which a driver cannot click at its bound", () => {
    expect(
      pressed.filter(({ tag, id }) => /\bdisabled\b/.test(tag) && !WAITED_FOR.includes(id)).map(({ path, id }) => `${path}: ${id}`),
    ).toEqual([]);
  });

  it.each(WAITED_FOR)("%s is grey until it can be pressed: only lib.mjs names it, in saveMarks, which waits for it", (id) => {
    const naming = readdirSync(DRIVERS).filter((n) => n.endsWith(".mjs") && readFileSync(join(DRIVERS, n), "utf8").includes(id));
    expect(naming).toEqual(["lib.mjs"]);
    expect(readFileSync(join(DRIVERS, "lib.mjs"), "utf8")).toMatch(
      new RegExp(`export async function saveMarks\\([\\s\\S]*?await tap\\([^\\n]*"${id}"`),
    );
  });
});

describe("§7.383 — a public page's link into the app sends a signed-out visitor to login", () => {
  const publicFiles = FILES.filter(({ path }) => /^features\/public-[\w-]+\//.test(path));
  const links = publicFiles.flatMap(({ path, src }) =>
    src.split("\n").filter((l) => /["`]\/\((parent|coach)\)\//.test(l)).map((line) => ({ path, line })),
  );

  it("finds the public pages and their links into the app", () => {
    expect(new Set(publicFiles.map((f) => f.path.split("/")[1])).size).toBeGreaterThanOrEqual(2);
    expect(links.length).toBeGreaterThanOrEqual(1);
  });

  it("every such link is chosen from the session, with /(auth)/login as the signed-out target", () => {
    expect(links.filter(({ line }) => !/\?[^:]*:\s*"\/\(auth\)\/login"/.test(line)).map(({ path }) => path)).toEqual([]);
  });
});

describe("§7.80 — the coach Classes stack can't be left behind a tab", () => {
  const src = FILES.find((f) => f.path === "app/(coach)/_layout.tsx")!.src;

  it("Classes has no tab, so no tab press can reopen it on an old page; its address still works", () => {
    expect(src).toMatch(/name="classes" options=\{\{[^}]*\bhref: null\b/);
    expect(FILES.some((f) => f.path === "app/(coach)/classes/index.tsx")).toBe(true);
  });

  it("never useFocusEffect or unmountOnBlur — both fire on programmatic entry and kill Today's Mark Attendance push", () => {
    expect(src.replace(/\/\/.*$|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, "")).not.toMatch(/\buseFocusEffect\b|\bunmountOnBlur\b/);
  });
});

describe("an unknown address renders inside RootLayout, which sends a signed-out visitor to sign-in", () => {
  it("the app has its own root +not-found screen", () => {
    const own = FILES.find((f) => f.path === "app/+not-found.tsx");
    expect(own?.src).toMatch(/export \{ Unmatched as default \} from "expo-router"/);
  });
});
