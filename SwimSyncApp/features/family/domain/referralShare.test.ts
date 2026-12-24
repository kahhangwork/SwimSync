import {
  buildReferralShareText,
  buildWhatsAppUrl,
} from "./referralShare";

describe("buildReferralShareText", () => {
  it("names the business and the code, and points at /welcome", () => {
    const t = buildReferralShareText("Coastal Swim School", "REF-ABCDE", true);
    expect(t).toMatch(/we both get a discount/);
    expect(t).toContain("Coastal Swim School");
    expect(t).toContain("REF-ABCDE");
    expect(t).toContain("https://swimsync.sg/welcome");
  });
});

describe("buildWhatsAppUrl", () => {
  it("URL-encodes the message into a wa.me link", () => {
    const url = buildWhatsAppUrl(buildReferralShareText("A & B Swim", "REF-XY2ZQ", true));
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(url).not.toContain(" ");
    expect(url).toContain("REF-XY2ZQ");
    expect(decodeURIComponent(url.split("text=")[1])).toContain("A & B Swim");
  });
});

it("promises no discount for a school with referrals off", () => {
  const text = buildReferralShareText("Splash", "REF-1", false);
  expect(text).toContain("REF-1");
  expect(text).not.toMatch(/discount/);
});
