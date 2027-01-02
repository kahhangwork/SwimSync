import { afterEach, expect, it, vi } from "vitest";

const request = new Request("https://admin.swimsync.sg/api/version", {
  headers: { Origin: "https://swimsync.sg" },
});
const sha = "a".repeat(40);
const ref = { ref: "refs/tags/swimsync-live", object: { type: "tag", sha } };
const tag = {
  sha,
  tag: "v1.2.3",
  object: { type: "commit", sha: "b".repeat(40) },
  message: "v1.2.3\n",
  tagger: "private",
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([
  tag,
  { ...tag, message: "v1.2.3\nprivate" },
  { ...tag, sha: "bad" },
  { ...tag, tag: "other" },
])("returns only a validated version %#", async (record) => {
  vi.stubEnv("SWIMSYNC_RELEASE_TOKEN", "private");
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(ref))
    .mockResolvedValueOnce(Response.json(record));
  vi.stubGlobal("fetch", fetch);
  const { GET } = await import("./route");
  const result = await GET(request);
  expect(result.status).toBe(record === tag ? 200 : 503);
  expect(await result.json()).toEqual({
    version: record === tag ? "v1.2.3" : null,
  });
  expect(result.headers.get("Access-Control-Allow-Origin")).toBe(
    "https://swimsync.sg",
  );
  await GET(request);
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [, init] of fetch.mock.calls) expect(init.headers["User-Agent"]).toBe("SwimSync");
  for (const [url] of fetch.mock.calls) expect(url).toMatch(/^https:\/\/api\.github\.com\/repositories\/1297523678\/git\//);
});

it("fails closed with no configuration or an upstream outage", async () => {
  vi.stubEnv("SWIMSYNC_RELEASE_TOKEN", "");
  const fetch = vi.fn().mockRejectedValue(new Error("private"));
  vi.stubGlobal("fetch", fetch);
  const { GET } = await import("./route");
  const missing = await GET(request);
  expect(missing.status).toBe(200);
  expect(await missing.json()).toEqual({ version: null });
  const www = await GET(
    new Request(request.url, {
      headers: { Origin: "https://www.swimsync.sg" },
    }),
  );
  expect(www.headers.get("Access-Control-Allow-Origin")).toBe(
    "https://www.swimsync.sg",
  );
  expect(www.headers.get("Vary")).toBe("Origin");
  const unknown = await GET(
    new Request(request.url, { headers: { Origin: "https://example.test" } }),
  );
  expect(unknown.headers.has("Access-Control-Allow-Origin")).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  vi.stubEnv("SWIMSYNC_RELEASE_TOKEN", "private");
  expect(await (await GET(request)).json()).toEqual({ version: null });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("answers a visitor while another visitor's lookup hangs, and never asks fetch to refuse redirects", async () => {
  vi.stubEnv("SWIMSYNC_RELEASE_TOKEN", "private");
  const fetch = vi
    .fn()
    .mockReturnValueOnce(new Promise(() => undefined))
    .mockResolvedValueOnce(Response.json(ref))
    .mockResolvedValueOnce(Response.json(tag));
  vi.stubGlobal("fetch", fetch);
  const { GET } = await import("./route");
  void GET(request);
  expect(await (await GET(request)).json()).toEqual({ version: "v1.2.3" });
  expect(fetch.mock.calls.map(([, init]) => init.redirect)).toEqual(["manual", "manual", "manual"]);
});

it.each(["fails", "finds the release before it"])("keeps the newest answer when an older lookup %s afterwards", async (late) => {
  vi.stubEnv("SWIMSYNC_RELEASE_TOKEN", "private");
  let answerFirst = (_: Response) => {};
  const fetch = vi
    .fn()
    .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
    .mockResolvedValueOnce(Response.json(ref))
    .mockResolvedValueOnce(Response.json(tag))
    .mockResolvedValueOnce(Response.json({ ...tag, tag: "v1.2.2", message: "v1.2.2" }));
  vi.stubGlobal("fetch", fetch);
  const { GET } = await import("./route");
  const first = GET(request);
  await GET(request);
  answerFirst(late === "fails" ? new Response(null, { status: 500 }) : Response.json(ref));
  expect(await (await first).json()).toEqual({ version: "v1.2.3" });
  expect(await (await GET(request)).json()).toEqual({ version: "v1.2.3" });
});
