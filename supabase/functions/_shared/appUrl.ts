const APP_URL = "https://app.swimchapter.com";
const RETIRED = new Set(["https://swimsync.sg", "https://www.swimsync.sg"]);

export function appUrlFrom(setting: string | undefined): string {
  const url = setting?.trim().replace(/\/+$/, "");
  return url && !RETIRED.has(url) ? url : APP_URL;
}
