
type InvokerClient = {
  functions: {
    invoke: (
      name: string,
      opts: { body: Record<string, unknown> },
    ) => Promise<unknown>;
  };
};

export const CREDIT_NOTE_EMAIL_TIMEOUT_MS = 3000;

const BILLABLE = ["present", "trial_paid"];

export function mayHaveIssuedCreditNote(
  before: Record<string, string | null>,
  after: Record<string, string | null>,
): boolean {
  for (const [studentId, next] of Object.entries(after)) {
    const prev = before[studentId] ?? null;
    if (prev === null || BILLABLE.includes(next ?? "")) continue;
    if (BILLABLE.includes(prev) || (prev === "absent" && next !== "absent")) return true;
  }
  return false;
}

export async function notifyCreditNoteEmails(
  client: InvokerClient,
  lessonSessionId: string,
  timeoutMs: number = CREDIT_NOTE_EMAIL_TIMEOUT_MS,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve()
        .then(() =>
          client.functions.invoke("credit-note-emails", {
            body: { lesson_session_id: lessonSessionId },
          }),
        )
        .catch(() => undefined),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch {
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
