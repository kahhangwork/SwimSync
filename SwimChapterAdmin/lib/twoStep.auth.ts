import { PRODUCT_NAME } from "./productName";
import { supabase } from "./supabase";
import {
  freeName,
  NOT_CHECKED,
  twoStepMessage,
  WRONG_CODE,
  type Authenticator,
  type Pairing,
  type TwoStepAnswer,
} from "./twoStep";

type Read<T> = { value: T; error: null } | { value: null; error: string };

const failed = (error: string) => ({ value: null, error }) as const;

export async function needsBackup(): Promise<Read<boolean>> {
  const { data: auth } = await supabase.auth.getSession();
  const me = auth.session?.user.id;
  if (!me) return failed(NOT_CHECKED);
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", me)
    .maybeSingle();
  if (error || !profile) return failed(NOT_CHECKED);
  if (profile.role === "platform_admin") return { value: true, error: null };
  if (profile.role !== "tenant_admin" || !profile.tenant_id) return { value: false, error: null };
  const { data: school, error: unread } = await supabase
    .from("tenants")
    .select("owner_profile_id")
    .eq("id", profile.tenant_id)
    .maybeSingle();
  if (unread || !school) return failed(NOT_CHECKED);
  return { value: school.owner_profile_id === me, error: null };
}

export async function listAuthenticators(): Promise<Read<Authenticator[]>> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) return failed(NOT_CHECKED);
  return {
    value: data.totp.map((f) => ({ id: f.id, name: f.friendly_name || "Authenticator", added: f.created_at })),
    error: null,
  };
}

export async function readTwoStep(): Promise<Read<TwoStepAnswer>> {
  const { data: level, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) return failed(NOT_CHECKED);
  if (level.currentLevel !== "aal2") {
    return { value: level.nextLevel === "aal2" ? "needs_code" : "ok", error: null };
  }
  const mine = await listAuthenticators();
  if (mine.error !== null) return mine;
  if (mine.value.length !== 1) return { value: "ok", error: null };
  const backup = await needsBackup();
  if (backup.error !== null) return backup;
  return { value: backup.value ? "needs_backup" : "ok", error: null };
}

export async function enterCode(code: string): Promise<string | null> {
  const mine = await listAuthenticators();
  if (mine.error !== null) return mine.error;
  for (const { id } of mine.value) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code });
    if (!error) return null;
    const message = twoStepMessage(error);
    if (message !== WRONG_CODE) return message;
  }
  return WRONG_CODE;
}

export async function startPairing(base: string): Promise<Read<Pairing>> {
  const { data: all, error: unread } = await supabase.auth.mfa.listFactors();
  if (unread) return failed(NOT_CHECKED);
  for (const unfinished of all.all.filter((f) => f.status === "unverified")) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: unfinished.id });
    if (error) return failed(twoStepMessage(error));
  }
  const taken = all.all.filter((f) => f.status === "verified").map((f) => f.friendly_name ?? "");
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: freeName(base, taken),
    issuer: `${PRODUCT_NAME} Admin`,
  });
  if (error) return failed(twoStepMessage(error));
  return { value: { id: data.id, picture: data.totp.qr_code, key: data.totp.secret }, error: null };
}

export async function finishPairing(id: string, code: string): Promise<string | null> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code });
  return error ? twoStepMessage(error) : null;
}

export async function removeAuthenticator(id: string): Promise<string | null> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
  if (error) return twoStepMessage(error);
  const { error: stale } = await supabase.auth.refreshSession();
  return stale ? NOT_CHECKED : null;
}
