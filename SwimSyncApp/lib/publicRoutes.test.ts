import fs from "node:fs";
import path from "node:path";
import { allowsNoSession, isPublicPage } from "./publicRoutes";

describe("allowsNoSession — what a signed-out load may open", () => {
  it.each(["/register", "/forgot-password", "/register/"])("opens %s", (p) => {
    expect(allowsNoSession(p)).toBe(true);
  });

  it.each(["/welcome", "/privacy", "/invoice/abc123", "/package/abc123"])("still opens the public page %s", (p) => {
    expect(allowsNoSession(p)).toBe(true);
  });

  it.each(["/reset-password", "/accept-invite"])("keeps %s gated", (p) => {
    expect(allowsNoSession(p)).toBe(false);
  });

  it.each(["/registered", "/register-admin", "/register/x", "/forgot-password-2"])(
    "does not match %s by prefix",
    (p) => {
      expect(allowsNoSession(p)).toBe(false);
    }
  );

  it.each(["/", "/login", "/home", "/schedule", "/billing/invoice/x"])("gates %s", (p) => {
    expect(allowsNoSession(p)).toBe(false);
  });
});

describe("isPublicPage — what a signed-in user stays on", () => {
  it("keeps a signed-in user on their invoice link", () => {
    expect(isPublicPage("/invoice/abc123")).toBe(true);
  });

  it.each(["/welcome", "/welcome/", "/privacy", "/privacy/", "/invoice", "/invoice/abc123", "/package", "/package/abc123"])(
    "matches %s on a segment boundary",
    (p) => {
      expect(isPublicPage(p)).toBe(true);
    }
  );

  it.each(["/welcomed", "/invoices", "/invoiceX/abc", "/packages", "/package-admin"])(
    "does not match %s by prefix",
    (p) => {
      expect(isPublicPage(p)).toBe(false);
      expect(allowsNoSession(p)).toBe(false);
    }
  );

  it.each(["/register", "/forgot-password", "/login"])("does not keep a signed-in user on %s", (p) => {
    expect(isPublicPage(p)).toBe(false);
  });
});

describe("the screens it names exist", () => {
  it.each(["register", "forgot-password"])("app/(auth)/%s.tsx", (name) => {
    expect(fs.existsSync(path.join(__dirname, "..", "app", "(auth)", `${name}.tsx`))).toBe(true);
  });
});
