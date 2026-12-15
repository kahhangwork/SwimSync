
export type ResolvedSession = {
  date: string;
  sessionId: string | null;
};

export type SessionResolution =
  | { kind: "use"; sessionId: string }
  | { kind: "create" }
  | { kind: "stale" };

export function resolveSessionForDate(
  resolved: ResolvedSession | null,
  date: string
): SessionResolution {
  if (resolved === null || resolved.date !== date) return { kind: "stale" };
  return resolved.sessionId === null
    ? { kind: "create" }
    : { kind: "use", sessionId: resolved.sessionId };
}

export function isShowingDate(
  resolved: ResolvedSession | null,
  date: string
): boolean {
  return resolved !== null && resolved.date === date;
}
