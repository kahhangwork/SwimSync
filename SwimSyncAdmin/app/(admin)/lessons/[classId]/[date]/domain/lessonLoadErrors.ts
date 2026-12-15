
export type ReadResult = { error: { message: string } | null };

export function firstLoadError(results: readonly ReadResult[]): string | null {
  return results.find((r) => r.error)?.error?.message ?? null;
}

export const SIGNED_OUT_MESSAGE =
  "Your sign-in has expired, so changes here can't be saved. Sign in again, then reopen this lesson.";
