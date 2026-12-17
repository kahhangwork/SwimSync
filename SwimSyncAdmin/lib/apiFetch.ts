export const CONNECTION_LOST =
  "Connection lost before the server answered. Reload the page to check whether it went through, then try again.";

export async function apiFetch(path: string, init: RequestInit) {
  try {
    const res = await fetch(path, init);
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, json };
  } catch {
    return { ok: false, json: { error: CONNECTION_LOST } };
  }
}
