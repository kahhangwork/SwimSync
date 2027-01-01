
const WELCOME_URL = "https://app.swimchapter.com/welcome";

export function buildReferralShareText(
  businessName: string,
  code: string,
  discount: boolean,
  onInvoices: boolean,
): string {
  return (
    `Join me at ${businessName} on SwimChapter! Use my referral code ${code} ` +
    `when you sign up${discount ? ` and we both get a discount on our swim${onInvoices ? "ming lessons" : " packages"}` : ""}. ` +
    WELCOME_URL
  );
}

export function buildWhatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
