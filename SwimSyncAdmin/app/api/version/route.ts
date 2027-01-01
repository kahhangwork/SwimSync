export const dynamic = "force-dynamic";

const base = "https://api.github.com/repos/kahhangwork/SwimSync/git/";
const pointer = "swimsync-live";
const appOrigins = new Set(["https://app.swimchapter.com", "https://swimsync.sg", "https://www.swimsync.sg"]);
const sha = /^[a-f0-9]{40}$/;
const version = /^v(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/;
let cached: { asked: number; expires: number; version: string | null } | undefined;
let lookups = 0;

async function lookup(token: string): Promise<string | null> {
  const signal = AbortSignal.timeout(4000);
  async function read(path: string) {
    const result = await fetch(base + path, {
      signal,
      cache: "no-store",
      redirect: "manual",
      headers: {
        "User-Agent": "SwimSync",
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
      },
    });
    if (!result.ok) throw new Error("Release unavailable");
    return result.json();
  }
  const ref = await read("ref/tags/" + pointer);
  if (
    ref.ref !== "refs/tags/" + pointer ||
    ref.object?.type !== "tag" ||
    !sha.test(ref.object.sha)
  )
    return null;
  const tag = await read("tags/" + ref.object.sha);
  if (
    tag.sha !== ref.object.sha ||
    tag.object?.type !== "commit" ||
    !sha.test(tag.object.sha) ||
    typeof tag.message !== "string"
  )
    return null;
  const value = tag.message.replace(/\n$/, "");
  return version.test(value) && tag.tag === value ? value : null;
}

export async function GET(request: Request) {
  const origin = request.headers.get("origin");
  const allowed = origin !== null && appOrigins.has(origin);
  const token = process.env.SWIMSYNC_RELEASE_TOKEN;
  if (token && (!cached || Date.now() >= cached.expires)) {
    const asked = ++lookups;
    const found = await lookup(token).catch(() => null);
    if (!cached || asked > cached.asked)
      cached = { asked, expires: Date.now() + 30000, version: found };
  }
  const version = token && cached ? cached.version : null;
  return Response.json(
    { version },
    {
      status: token && !version ? 503 : 200,
      headers: {
        ...(allowed ? { "Access-Control-Allow-Origin": origin } : {}),
        Vary: "Origin",
        "Cache-Control": "no-store",
      },
    },
  );
}
