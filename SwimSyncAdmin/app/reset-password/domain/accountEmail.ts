export function accountEmailOf(session: unknown): string | null {
  const email = (session as { user?: { email?: unknown } } | null)?.user?.email;
  return typeof email === "string" && email.trim() !== "" ? email : null;
}
