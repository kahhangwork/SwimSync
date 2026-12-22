import { loadLogo, saveLogo } from "../dao/business.repo";
import { logoPublicUrl, removeLogoFile, uploadLogoFile } from "../dao/business.storage";

const MAX_BYTES = 1048576;
const LOST = "the connection was lost";

export type LogoChange = { file: File } | { url: string } | "remove";
export type LogoResult = { url: string | null } | { error: string; uploaded?: string };

type Reply = { data: unknown; error: { message: string; code?: string; name?: string } | null; status?: number };

async function refusalOf(call: () => PromiseLike<Reply>): Promise<string | null> {
  try {
    const { data, error, status } = await call();
    if (status === 0 || error?.name === "StorageUnknownError") return LOST;
    if (error?.code === "PGRST116") return "nothing was changed";
    if (error || !data) return error?.message || "nothing was changed";
    return null;
  } catch {
    return LOST;
  }
}

export async function readLogo(tenant: string): Promise<{ url: string | null } | null> {
  try {
    const { data, error } = await loadLogo(tenant);
    return error ? null : { url: data.logo_url };
  } catch {
    return null;
  }
}

async function saveUrl(tenant: string, url: string | null): Promise<string | null> {
  const refusal = await refusalOf(() => saveLogo(tenant, url));
  if (!refusal) return null;
  const now = await readLogo(tenant);
  return now?.url === url ? null : refusal;
}

export function logoFileProblem({ type, size }: { type: string; size: number }): string | null {
  if (type !== "image/png" && type !== "image/jpeg") return "Choose a PNG or JPG picture.";
  return size > MAX_BYTES ? "This picture is over 1 MB. Choose a smaller one." : null;
}

export async function changeLogo(tenant: string, change: LogoChange): Promise<LogoResult> {
  if (change === "remove") {
    const refusal = await saveUrl(tenant, null);
    if (refusal) return { error: `Could not remove the logo, so emails may still show it: ${refusal}` };
    const now = await readLogo(tenant);
    if (now?.url === null) await refusalOf(() => removeLogoFile(tenant));
    return { url: null };
  }
  if ("file" in change) {
    const problem = logoFileProblem(change.file);
    if (problem) return { error: problem };
    const refusal = await refusalOf(() => uploadLogoFile(tenant, change.file));
    if (refusal) return { error: `Could not upload the logo: ${refusal}` };
  }
  const url = "url" in change ? change.url : `${logoPublicUrl(tenant)}?t=${Date.now()}`;
  const refusal = await saveUrl(tenant, url);
  return refusal ? { error: `The logo was uploaded but not saved: ${refusal}`, uploaded: url } : { url };
}
