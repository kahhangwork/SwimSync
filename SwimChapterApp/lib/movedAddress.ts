const NEW_ADDRESS = "https://app.swimchapter.com";
const OLD_HOSTS = ["swimsync.sg", "www.swimsync.sg"];
const STAY_ON_THE_OLD_ADDRESS = ["/invoice", "/package", "/reset-password", "/accept-invite"];
const SAME_PAGE = ["/register", "/welcome", "/privacy", "/forgot-password"];
const MARK = "#moved";

export const MOVED_NOTE = "We've moved to SwimChapter. Please update your bookmark.";

type Page = { hostname: string; pathname: string };

export function newAddressFor({ hostname, pathname }: Page): string | null {
  if (!OLD_HOSTS.includes(hostname)) return null;
  const path = pathname.replace(/\/+$/, "");
  if (STAY_ON_THE_OLD_ADDRESS.some((p) => path === p || path.startsWith(p + "/"))) return null;
  return SAME_PAGE.includes(path) ? NEW_ADDRESS + path : `${NEW_ADDRESS}/login${MARK}`;
}

export const cameFromOldAddress = (() => {
  if (typeof window === "undefined" || window.location?.hash !== MARK) return false;
  window.history.replaceState(window.history.state, "", window.location.pathname);
  return true;
})();
