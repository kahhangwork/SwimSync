import { afterEach, describe, expect, it, vi } from "vitest";
import { adminUrlFor } from "./siteUrls";

describe("the parent app address in an invite", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it.each([["development", "http://localhost:8081"], ["production", "https://app.swimchapter.com"]])(
    "with no setting, %s uses %s",
    async (mode, url) => {
      vi.stubEnv("NEXT_PUBLIC_APP_URL", undefined);
      vi.stubEnv("NODE_ENV", mode);
      vi.resetModules();
      expect((await import("./siteUrls")).APP_URL).toBe(url);
    },
  );
});

describe("an old or empty app address setting", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

  it.each(["", "https://swimsync.sg", "https://www.swimsync.sg/"])("%j is ignored", async (old) => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", old);
    vi.resetModules();
    expect((await import("./siteUrls")).APP_URL).toBe("https://app.swimchapter.com");
  });
});

describe("the admin address in an invite", () => {
  it("is the new address, whichever address the admin used", () => {
    for (const from of ["https://admin.swimchapter.com/api/x", "https://admin.swimsync.sg/api/x", "https://evil.example/api/x"])
      expect(adminUrlFor(from)).toBe("https://admin.swimchapter.com");
  });

  it("stays on this computer when testing", () => {
    expect(adminUrlFor("http://localhost:3000/api/x")).toBe("http://localhost:3000");
    expect(adminUrlFor("http://127.0.0.1:3000/api/x")).toBe("http://127.0.0.1:3000");
  });
});
