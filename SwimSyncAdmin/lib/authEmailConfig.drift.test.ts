import { describe, it, expect } from "vitest";

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const CONFIG = join(ROOT, "supabase", "config.toml");

function stripInlineComment(value: string): string {
  let quote: string | null = null;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === "#") {
      return value.slice(0, i);
    }
  }
  return value;
}
function readToml(path: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  let section = "";
  for (const raw of readFileSync(path, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const header = line.match(/^\[([^\]]+)\]$/);
    if (header) {
      section = header[1];
      out[section] ??= {};
      continue;
    }
    const kv = line.match(/^([A-Za-z0-9_]+)\s*=\s*(.+?)\s*$/);
    if (kv && section) {
      out[section] ??= {};
      const value = stripInlineComment(kv[2]).trim();
      out[section][kv[1]] = value.replace(/^"(.*)"$/, "$1");
    }
  }
  return out;
}

function templateBody(relPath: string): string {
  return readFileSync(join(ROOT, relPath.replace(/^\.\//, "")), "utf8").replace(
    /<!--[\s\S]*?-->/g,
    "",
  );
}

function templateVars(body: string): string[] {
  return [...body.matchAll(/\{\{([\s\S]*?)\}\}/g)].flatMap((action) =>
    [...action[1].matchAll(/(?<![\w.])\.(\w+)/g)].map((m) => m[1]),
  );
}

const ALLOWED_VARS = new Set([
  "ConfirmationURL",
  "Token",
  "TokenHash",
  "SiteURL",
  "Email",
  "RedirectTo",
  "Data",
]);

const BRANDED_TEMPLATES = [
  { section: "auth.email.template.recovery", label: "password reset" },
  { section: "auth.email.template.confirmation", label: "signup confirmation" },
];

describe("supabase auth email config", () => {
  const toml = readToml(CONFIG);

  it("keeps signup confirmation OFF — it stranded web parents once", () => {
    expect(toml["auth.email"], "[auth.email] section is missing").toBeDefined();
    expect(toml["auth.email"].enable_confirmations).toBe("false");
  });

  for (const { section, label } of BRANDED_TEMPLATES) {
    describe(`${label} template`, () => {
      const contentPath = (): string => {
        const rel = toml[section]?.content_path;
        expect(rel, `[${section}] has no content_path`).toBeTruthy();
        return rel as string;

      };

      it("is wired to a file that exists", () => {
        const block = toml[section];
        expect(block, `[${section}] is missing from config.toml`).toBeDefined();
        expect(block.subject, `[${section}] has no subject`).toBeTruthy();
        const rel = contentPath();
        expect(
          existsSync(join(ROOT, rel.replace(/^\.\//, ""))),
          `${rel} does not exist — Supabase would silently send its stock default`,
        ).toBe(true);
      });

      it("links somewhere and uses only real Supabase vars", () => {
        const body = templateBody(contentPath());
        expect(body).toContain("{{ .ConfirmationURL }}");
        const used = templateVars(body);
        expect(used.length).toBeGreaterThan(0);
        expect(used.filter((v) => !ALLOWED_VARS.has(v))).toEqual([]);
      });

      it("carries no external assets — email clients strip them", () => {
        const body = templateBody(contentPath());
        expect(body).not.toMatch(/<style[\s>]/i);
        expect(body).not.toMatch(/<link[\s>]/i);
        expect(body).not.toMatch(/src\s*=\s*["']https?:/i);
      });

      it("is styled email-safe, Geist first with a system fallback", () => {
        const body = templateBody(contentPath());
        for (const b of ["var(", "display:flex", "display:grid", "@font-face", "@import"]) {
          expect(body).not.toContain(b);
        }
        const families = [...body.matchAll(/font-family:([^;"]+)/g)].map((m) => m[1]);
        expect(families.length).toBeGreaterThan(0);
        for (const f of families) {
          expect(f.startsWith("Geist,"), `font-family must start with Geist: ${f}`).toBe(true);
          expect(/sans-serif\s*$/.test(f), `font-family must end in a system fallback: ${f}`).toBe(true);
        }
      });
    });
  }
});
