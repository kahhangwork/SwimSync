export const CONNECTION_LOST =
  "Connection lost before the server answered. Reload the page to check whether it went through, then try again.";

export async function apiFetch(path: string, init: RequestInit) {
  try {
    const res = await fetch(path, init);
    const json = await res.json().catch((e) => {
      if (res.ok) throw e;
      return {};
    });
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false, status: 0, json: { error: CONNECTION_LOST } };
  }
}
