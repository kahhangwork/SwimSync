
export type ClockRpc = {
  rpc: (fn: "app_now") => PromiseLike<{ data: unknown; error: unknown }>;
};

export const MAX_PROD_SKEW_MS = 120_000;
export const RETRY_BACKOFF_MS = 500;

const LOCAL_HOSTS = new Set(["kong", "localhost", "127.0.0.1", "host.docker.internal"]);

export function isLocalSupabaseUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function parseDbNow(data: unknown): Date {
  if (typeof data !== "string") {
    throw new Error(`could not read the database clock: expected a timestamp string, got ${data === null ? "null" : typeof data}`);
  }
  const d = new Date(data);
  if (!Number.isFinite(d.getTime())) {
    throw new Error(`could not read the database clock: unparseable timestamp "${data.slice(0, 64)}"`);
  }
  return d;
}

type ClockDeps = {
  supabaseUrl: string | undefined;
  wallNow?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export async function dbNow(client: ClockRpc, deps: ClockDeps): Promise<Date> {
  const wallNow = deps.wallNow ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  let res = await client.rpc("app_now");
  if (res.error) {
    await sleep(RETRY_BACKOFF_MS);
    res = await client.rpc("app_now");
  }
  if (res.error) {
    const msg = (res.error as { message?: string }).message ?? String(res.error);
    throw new Error(`could not read the database clock: ${msg}`);
  }

  const d = parseDbNow(res.data);
  if (!isLocalSupabaseUrl(deps.supabaseUrl)) {
    const skew = Math.abs(d.getTime() - wallNow());
    if (skew > MAX_PROD_SKEW_MS) {
      throw new Error(
        `could not read the database clock: it is ${Math.round(skew / 1000)}s from the wall clock ` +
          `(limit ${MAX_PROD_SKEW_MS / 1000}s off a local stack)`
      );
    }
  }
  return d;
}

export async function withDbNow<T extends { now?: Date }>(
  opts: T,
  client: ClockRpc,
  deps: ClockDeps
): Promise<T> {
  return { ...opts, now: await dbNow(client, deps) };
}
