export const TWO_STEP_ANSWERS = ["ok", "needs_code", "needs_setup", "needs_backup", "signed_out"] as const;
export type TwoStepAnswer = (typeof TWO_STEP_ANSWERS)[number];

export type Authenticator = { id: string; name: string; added: string };

export type Pairing = { id: string; picture: string; key: string };

export const WRONG_CODE = "That code didn't work. Enter the newest code from your app.";
export const TRY_LATER = "Too many attempts. Wait a few minutes, then try again.";
export const NOT_CHECKED = "We couldn't check that. Check your connection, then try again.";

export const QR_GONE = "That QR code no longer works. Show a new one and scan it.";

const SENT_TO = "/two-step";

export function cleanCode(typed: string): string {
  return typed.replace(/\D/g, "").slice(0, 6);
}

export function twoStepMessage(error: { code?: string; status?: number }): string {
  if (error.code === "mfa_verification_failed") return WRONG_CODE;
  if (error.code === "mfa_factor_not_found") return QR_GONE;
  if (error.status === 429) return TRY_LATER;
  return NOT_CHECKED;
}

export function freeName(base: string, taken: readonly string[]): string {
  if (!taken.includes(base)) return base;
  let n = 2;
  while (taken.includes(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

export function fewestToKeep(needsBackup: boolean): number {
  return needsBackup ? 2 : 1;
}

export function twoStepHref(from: string): string {
  return `${SENT_TO}?next=${encodeURIComponent(from)}`;
}

export function pageAfter(search: string): string {
  const next = new URLSearchParams(search).get("next") ?? "";
  const here = "https://admin.invalid";
  if (!next.startsWith("/") || !URL.canParse(next, here)) return "/dashboard";
  const url = new URL(next, here);
  if (url.origin !== here || url.pathname.startsWith("//") || url.pathname === SENT_TO) return "/dashboard";
  return url.pathname + url.search;
}
