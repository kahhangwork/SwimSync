const RETIRED = new Set(["https://swimsync.sg", "https://www.swimsync.sg"]);
const setting = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");

export const APP_URL =
  (setting && !RETIRED.has(setting) ? setting : null) ??
  (process.env.NODE_ENV === "development" ? "http://localhost:8081" : "https://app.swimchapter.com");
const ADMIN_URL = "https://admin.swimchapter.com";
const LOCAL = new Set(["localhost", "127.0.0.1"]);

export function adminUrlFor(requestUrl: string): string {
  const { hostname, origin } = new URL(requestUrl);
  return LOCAL.has(hostname) ? origin : ADMIN_URL;
}
