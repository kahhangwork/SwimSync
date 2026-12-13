import { fetchInvoiceForPay, fetchPackageForPay } from "./paynow.repo";

const mockChain: unknown[][] = [];
jest.mock("@/lib/supabase", () => {
  const proxy: any = new Proxy(
    {},
    {
      get: (_t, name) => {
        if (name === "then") return undefined;
        return (...args: unknown[]) => {
          mockChain.push([name, ...args]);
          return proxy;
        };
      },
    }
  );
  return { supabase: proxy };
});

const recorded = () =>
  mockChain.map((c) => (c[0] === "select" ? ["select", String(c[1]).replace(/\s+/g, "")] : c));

beforeEach(() => {
  mockChain.length = 0;
});

describe("paynow.repo — the in-app QR locks what the family OWES (§7.166)", () => {
  it("a package reads amount_payable, never total_value", () => {
    fetchPackageForPay("pkg-1");
    expect(recorded()).toEqual([
      ["from", "parent_packages"],
      ["select", "name,amount_payable,reference_number,tenants(display_name,paynow_qr_url,paynow_uen,paynow_mobile)"],
      ["eq", "id", "pkg-1"],
      ["single"],
    ]);
  });

  it("an invoice reads net_amount", () => {
    fetchInvoiceForPay("inv-1");
    expect(recorded()).toEqual([
      ["from", "invoices"],
      ["select", "net_amount,billing_month,reference_number,tenants(display_name,paynow_qr_url,paynow_uen,paynow_mobile)"],
      ["eq", "id", "inv-1"],
      ["single"],
    ]);
  });
});
