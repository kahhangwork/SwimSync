import {
  buildReferralShareText,
  buildWhatsAppUrl,
  rewardSummary,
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

describe("rewardSummary", () => {
  it("nudges when there are none, singular for one, plural above", () => {
    expect(rewardSummary(0)).toMatch(/Refer a friend/);
    expect(rewardSummary(1)).toMatch(/^1 reward waiting/);
    expect(rewardSummary(3)).toMatch(/^3 rewards waiting/);
  });
});
