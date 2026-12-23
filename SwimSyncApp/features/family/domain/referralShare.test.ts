import {
  buildReferralShareText,
  buildWhatsAppUrl,
} from "./referralShare";

describe("buildReferralShareText", () => {
  it("names the business and the code, and points at /welcome", () => {
    const t = buildReferralShareText("Coastal Swim School", "REF-ABCDE");
    expect(t).toContain("Coastal Swim School");
    expect(t).toContain("REF-ABCDE");
    expect(t).toContain("https://swimsync.sg/welcome");
  });
});

describe("buildWhatsAppUrl", () => {
  it("URL-encodes the message into a wa.me link", () => {
    const url = buildWhatsAppUrl(buildReferralShareText("A & B Swim", "REF-XY2ZQ"));
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(url).not.toContain(" ");
    expect(url).toContain("REF-XY2ZQ");
    expect(decodeURIComponent(url.split("text=")[1])).toContain("A & B Swim");
  });
});
