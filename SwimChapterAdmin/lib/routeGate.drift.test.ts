import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const API = join(__dirname, "..", "app", "api");
const OPEN = ["version"];
const GATES = "requireActiveAdmin|requireOwner|requireArea|requireBiller|requirePlatformAdmin";
const HANDLER = /export\s+(?:async\s+function\s+|const\s+)(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;
const GATED = new RegExp(
  String.raw`export async function (?:GET|POST|PUT|PATCH|DELETE)\(req: NextRequest\)[^{]*\{\s*(?:try \{\s*)?const gate = await (?:${GATES})\([^;]*\);\s*if \(!gate\.ok\) return gate\.response;`,
  "g"
);

function problem(src: string): string | null {
  const handlers = src.match(HANDLER)?.length ?? 0;
  if (handlers === 0) return "has no handler this test can read";
  if ((src.match(GATED)?.length ?? 0) !== handlers) return "does something before asking the shared gate";
  if (/export\s*(?:\{|\*)/.test(src)) return "re-exports a handler";
  if (/createAdminClient|SERVICE_ROLE|createClient/.test(src)) return "makes its own database client";
  return null;
}

const routes = readdirSync(API, { recursive: true, encoding: "utf8" }).filter((p) => /(^|\/)route\.tsx?$/.test(p));
const read = (path: string) => readFileSync(join(API, path), "utf8");

describe("every admin route asks the shared gate first", () => {
  it("finds the routes", () => {
    expect(routes.length).toBeGreaterThanOrEqual(19);
    for (const name of OPEN) expect(routes).toContain(`${name}/route.ts`);
  });

  it.each(routes.filter((p) => !OPEN.includes(p.split("/")[0])))("%s", (path) => {
    expect(problem(read(path))).toBeNull();
  });

  it("the open routes never touch the database", () => {
    for (const name of OPEN) expect(read(`${name}/route.ts`)).not.toMatch(/supabase/i);
  });

  const good = `export async function POST(req: NextRequest) {\n  const gate = await requireArea(req, "billing", "edit");\n  if (!gate.ok) return gate.response;\n}\n`;
  it.each([
    ["accepts a gated handler", good, null],
    ["an ungated handler beside a gated one", `${good}export async function GET() {}\n`, "does something before asking the shared gate"],
    ["a gate whose answer is ignored", good.replace("  if (!gate.ok) return gate.response;\n", ""), "does something before asking the shared gate"],
    ["accepts a gate inside a try", good.replace("{\n", "{\n  try {\n"), null],
    ["work done before the gate", good.replace("{\n", "{\n  await req.json();\n"), "does something before asking the shared gate"],
    ["its own full-rights client", `${good}const db = createAdminClient();\n`, "makes its own database client"],
    ["a handler from another file", `${good}export { GET } from "./other";\n`, "re-exports a handler"],
    ["no handler", "export const x = 1;\n", "has no handler this test can read"],
  ])("self-test: %s", (_label, src, want) => {
    expect(problem(src)).toBe(want);
  });
});

describe("the shared gates ask the database as the caller", () => {
  const source = (file: string) => readFileSync(join(__dirname, file), "utf8");

  it("every school gate starts from adminCaller", () => {
    const src = source("adminManagementGate.ts");
    const bodies = [...src.matchAll(/(?:export )?async function (gate|require[A-Z]\w+)\([\s\S]*?\{\n([\s\S]*?)\n\}/g)];
    expect(bodies.length).toBeGreaterThanOrEqual(5);
    for (const [, name, body] of bodies) expect(body.trimStart(), name).toMatch(/^(const \w+ = await|return) (adminCaller|gate)\(req/);
    expect(src).not.toMatch(/getUser|createClient/);
  });

  it("the platform gate is the platform caller", () => {
    expect(source("platformGate.ts").trim()).toBe('export { platformCaller as requirePlatformAdmin } from "@/lib/adminCaller";');
  });
});
