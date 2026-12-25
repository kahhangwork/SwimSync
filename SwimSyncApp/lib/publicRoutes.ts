
const PUBLIC_PAGES = ["/welcome", "/invoice", "/package", "/privacy"];

const SIGNED_OUT_SCREENS = ["/register", "/forgot-password"];

const trimSlash = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

export function isPublicPage(pathname: string): boolean {
  return PUBLIC_PAGES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

export function allowsNoSession(pathname: string): boolean {
  return isPublicPage(pathname) || SIGNED_OUT_SCREENS.includes(trimSlash(pathname));
}
