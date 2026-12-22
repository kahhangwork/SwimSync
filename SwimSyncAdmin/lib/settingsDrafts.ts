const PREFIX = "swimsync-settings:";

export type SettingsOwner = { userId: string; tenantId: string };

const keyOf = ({ userId, tenantId }: SettingsOwner, page: string) => `${PREFIX}${userId}:${tenantId}:${page}`;

export function readDraft(owner: SettingsOwner, page: string): unknown {
  try {
    const raw = sessionStorage.getItem(keyOf(owner, page));
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

export function replaceDraft(owner: SettingsOwner, page: string, expected: unknown, next: unknown): void {
  if (JSON.stringify(readDraft(owner, page)) !== JSON.stringify(expected)) return;
  if (next === null) clearDraft(owner, page);
  else writeDraft(owner, page, next);
}

export function writeDraft(owner: SettingsOwner, page: string, draft: unknown): void {
  try {
    sessionStorage.setItem(keyOf(owner, page), JSON.stringify(draft));
  } catch {
    return;
  }
}

export function clearDraft(owner: SettingsOwner, page: string): void {
  try {
    sessionStorage.removeItem(keyOf(owner, page));
  } catch {
    return;
  }
}

export function clearAllDrafts(): void {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
  } catch {
    return;
  }
}
