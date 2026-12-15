
const WELCOME_URL = "https://swimsync.sg/welcome";

export function buildReferralShareText(
  businessName: string,
  code: string,
): string {
  return (
    `Join me at ${businessName} on SwimSync! Use my referral code ${code} ` +
    `when you sign up and we both get a discount on our swim packages. ` +
    WELCOME_URL
  );
}

export function buildWhatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function rewardSummary(availableCount: number): string {
  if (availableCount <= 0) {
    return "Refer a friend to earn a discount on your next package.";
  }
  return availableCount === 1
    ? "1 reward waiting — a discount on your next package."
    : `${availableCount} rewards waiting — discounts on your next packages.`;
}
