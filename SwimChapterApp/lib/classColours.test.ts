import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CLASS_STRIPES, discColours, initialsOf, NO_STRIPE, stripeFor } from "./classColours";

describe("class colours", () => {
  it("has exactly the admin panel's colours, so a class looks the same in both", () => {
    const admin = readFileSync(join(__dirname, "../../SwimChapterAdmin/lib/classColours.ts"), "utf8");
    const keys = [...admin.matchAll(/\{ key: "(\w+)",\s+label/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThanOrEqual(12);
    expect(Object.keys(CLASS_STRIPES)).toEqual(keys);
  });

  it("no colour, or one this version does not know, is grey", () => {
    expect([stripeFor(null), stripeFor("plaid"), stripeFor("sky")]).toEqual([NO_STRIPE, NO_STRIPE, "#0ea5e9"]);
  });

  it("initials and disc", () => {
    expect([initialsOf("Isla Koh"), initialsOf(" mia "), initialsOf("Wei Ling Ong"), initialsOf("")]).toEqual(["IK", "M", "WL", ""]);
    expect(discColours("Isla Koh")).toEqual(discColours("Isla Koh"));
  });
});
