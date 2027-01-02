import { fetchPublicInvoice, postPublicInvoiceClaim } from "./publicInvoice.api";
import { fetchPublicPackage, postPublicPackageClaim } from "../../public-package/dao/publicPackage.api";

const ALLOWED = ["content-type"];

describe("the public pages send only the headers public-invoice / public-package allow (§7.264)", () => {
  const calls: { url: string; init?: RequestInit }[] = [];

  beforeEach(() => {
    calls.length = 0;
    global.fetch = jest.fn((url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return Promise.resolve(new Response("{}"));
    }) as unknown as typeof fetch;
  });

  it.each([
    ["fetchPublicInvoice", () => fetchPublicInvoice("t")],
    ["postPublicInvoiceClaim", () => postPublicInvoiceClaim("t")],
    ["fetchPublicPackage", () => fetchPublicPackage("t")],
    ["postPublicPackageClaim", () => postPublicPackageClaim("t")],
  ])("%s adds no header the function's Allow-Headers (content-type) refuses", async (_name, call) => {
    await call();
    expect(calls).toHaveLength(1);
    const sent = Object.keys((calls[0].init?.headers as Record<string, string> | undefined) ?? {});
    expect(sent.filter((h) => !ALLOWED.includes(h.toLowerCase()))).toEqual([]);
  });
});
