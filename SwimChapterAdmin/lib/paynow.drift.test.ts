import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (app: string) => readFileSync(join(__dirname, "..", "..", app, "lib", "paynow.ts"), "utf8");

it("the admin's test QR and the parents' QR are made by the same code", () => {
  expect(read("SwimChapterApp")).toContain("buildPayNowPayload");
  expect(read("SwimChapterAdmin"), "Copy SwimChapterApp/lib/paynow.ts over SwimChapterAdmin/lib/paynow.ts").toBe(read("SwimChapterApp"));
});
