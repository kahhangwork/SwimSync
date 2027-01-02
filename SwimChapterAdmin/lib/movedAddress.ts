const NEW_ADDRESS = "https://admin.swimchapter.com";
const OLD_HOST = "admin.swimsync.sg";
const STAY_ON_THE_OLD_ADDRESS = ["/accept-invite", "/reset-password"];

export const MOVED_MARK = "#moved";
export const MOVED_NOTE = "We've moved to SwimChapter. Please update your bookmark.";

export function newAddressFor(host: string | null, pathname: string): string | null {
  const path = pathname.replace(/\/+$/, "");
  if (host !== OLD_HOST || STAY_ON_THE_OLD_ADDRESS.includes(path)) return null;
  return `${NEW_ADDRESS}${path === "/forgot-password" ? path : "/login"}${MOVED_MARK}`;
}
