import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { phoneDraft, contactNumber, countryList, displayPhone } from "./contactPhone";

describe("international contacts", () => {
  it("round trips local and pasted numbers with one calling code", () => {
    for (const input of ["91234567", "65 9123 4567", "+65 9123 4567", "0065 91234567"])
      expect(contactNumber(input)).toBe("+6591234567");
    expect(phoneDraft("0123456789", "MY")).toBe("+60123456789");
    expect(phoneDraft("+61 491 234 567", "SG")).toBe("+61491234567");
    expect(displayPhone("+6591234567")).toBe("+65 9123 4567");
    expect(countryList("+60").some((c) => c.code === "MY")).toBe(true);
  });
  it("does not guess a country from the last digits or forward extensions", () => {
    for (const v of ["", "1234", "441234567890", "91234567 ext 123", "9123+4567", "++6591234567"])
      expect(contactNumber(v)).toBeNull();
    expect(contactNumber(phoneDraft("91234567", "GB"))).toBeNull();
  });
  it("keeps both clients on identical parsing rules", () => {
    for (const file of ["contactPhone.ts", "usePhoneInput.ts", "phoneRegions.json"])
      expect(readFileSync(join(__dirname, file), "utf8")).toEqual(
        readFileSync(join(__dirname, "../../SwimChapterApp/lib", file), "utf8"),
      );
  });
});

it("keeps country search usable without Intl.DisplayNames", async () => {
  const { vi } = await import("vitest");
  vi.resetModules();
  vi.stubGlobal("Intl", { ...Intl, DisplayNames: undefined });
  try {
    const { countryList } = await import("./contactPhone");
    expect(countryList("Malaysia").map((c) => c.code)).toContain("MY");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("rejects Singapore service numbers for new contacts without blocking international numbers", () => {
  const cases: [string, boolean][] = JSON.parse(readFileSync(join(__dirname, "../../scripts/contact-phone-cases.json"), "utf8"));
  expect(cases.length).toBeGreaterThan(10);
  for (const [raw, valid] of cases) {
    expect(contactNumber(raw)).toBe(valid ? raw : null);
    if (valid || !raw.startsWith("+65")) continue;
    expect(contactNumber(raw)).toBeNull();
    expect(contactNumber(phoneDraft(raw, "SG"))).toBeNull();
    expect(contactNumber(phoneDraft(raw.slice(3), "SG"))).toBeNull();
  }
  const versions = ["SwimChapterAdmin", "SwimChapterApp"].map((app) =>
    JSON.parse(readFileSync(join(__dirname, "../..", app, "package.json"), "utf8")).dependencies["libphonenumber-js"]
  );
  expect(versions[0]).toMatch(/^\d+\.\d+\.\d+$/);
  expect(versions[0]).toBe(versions[1]);
  expect(displayPhone("+6518001234567")).toContain("+65");
});
