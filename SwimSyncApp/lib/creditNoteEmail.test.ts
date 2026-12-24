
import {
  CREDIT_NOTE_EMAIL_TIMEOUT_MS,
  mayHaveIssuedCreditNote,
  notifyCreditNoteEmails,
} from "./creditNoteEmail";

function deferredClient() {
  let release: (v?: unknown) => void = () => {};
  const calls: { name: string; body: unknown }[] = [];
  const client = {
    functions: {
      invoke: (name: string, opts: { body: unknown }) => {
        calls.push({ name, body: opts.body });
        return new Promise((resolve) => {
          release = resolve;
        });
      },
    },
  };
  return { client, calls, release: () => release() };
}

async function drainMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
}

describe("notifyCreditNoteEmails", () => {
  it("calls credit-note-emails with the lesson session id", async () => {
    const calls: { name: string; body: unknown }[] = [];
    const client = {
      functions: {
        invoke: (name: string, opts: { body: unknown }) => {
          calls.push({ name, body: opts.body });
          return Promise.resolve({ data: { sent: 1 } });
        },
      },
    };

    await notifyCreditNoteEmails(client, "d0000000-0000-0000-0000-000000000003");

    expect(calls).toHaveLength(1);
    expect(calls[0].name).toBe("credit-note-emails");
    expect(calls[0].body).toEqual({
      lesson_session_id: "d0000000-0000-0000-0000-000000000003",
    });
  });

  it("⚠ RISK 9: does NOT resolve before the invoke settles", async () => {
    const { client, release } = deferredClient();
    let settled = false;

    const pending = notifyCreditNoteEmails(client, "session-1", 10_000).then(() => {
      settled = true;
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);

    release();
    await pending;
    expect(settled).toBe(true);
  });

  it("resolves once the invoke settles, without waiting out the timeout", async () => {
    const { client, release } = deferredClient();
    const pending = notifyCreditNoteEmails(client, "session-1", 60_000);
    await drainMicrotasks();
    release();
    await expect(pending).resolves.toBeUndefined();
  });

  it("⚠ RISK 9: gives up after the timeout rather than blocking the save", async () => {
    jest.useFakeTimers();
    try {
      const { client } = deferredClient();
      let settled = false;
      const pending = notifyCreditNoteEmails(client, "session-1", 3000).then(() => {
        settled = true;
      });

      await Promise.resolve();
      expect(settled).toBe(false);

      jest.advanceTimersByTime(3000);
      await pending;
      expect(settled).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it("swallows a rejected invoke — a failed email never fails the save", async () => {
    const client = {
      functions: {
        invoke: () => Promise.reject(new Error("network down")),
      },
    };
    await expect(
      notifyCreditNoteEmails(client, "session-1"),
    ).resolves.toBeUndefined();
  });

  it("swallows a synchronous throw from invoke", async () => {
    const client = {
      functions: {
        invoke: () => {
          throw new Error("client exploded");
        },
      },
    };
    await expect(
      notifyCreditNoteEmails(client, "session-1"),
    ).resolves.toBeUndefined();
  });

  it("leaves no pending timer once the invoke settles", async () => {
    jest.useFakeTimers();
    try {
      const { client, release } = deferredClient();
      const pending = notifyCreditNoteEmails(client, "session-1", 3000);
      await drainMicrotasks();
      expect(jest.getTimerCount()).toBe(1);
      release();
      await pending;
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("defaults to a 3s bound", () => {
    expect(CREDIT_NOTE_EMAIL_TIMEOUT_MS).toBe(3000);
  });
});

describe("mayHaveIssuedCreditNote", () => {
  it("true when a student leaves present for a non-billable status", () => {
    expect(mayHaveIssuedCreditNote({ s1: "present" }, { s1: "absent" })).toBe(true);
    expect(mayHaveIssuedCreditNote({ s1: "present" }, { s1: "cancelled_rain" })).toBe(true);
    expect(mayHaveIssuedCreditNote({ s1: "present" }, { s1: "cancelled_coach" })).toBe(true);
    expect(mayHaveIssuedCreditNote({ s1: "present" }, { s1: "trial_free" })).toBe(true);
  });

  it("true when a PAID TRIAL becomes non-billable — trial_paid is billable too", () => {
    expect(mayHaveIssuedCreditNote({ s1: "trial_paid" }, { s1: "absent" })).toBe(true);
  });

  it("false for a move BETWEEN billable statuses", () => {
    expect(mayHaveIssuedCreditNote({ s1: "present" }, { s1: "trial_paid" })).toBe(false);
    expect(mayHaveIssuedCreditNote({ s1: "trial_paid" }, { s1: "present" })).toBe(false);
  });

  it("false for the ordinary first-time mark — no previous status at all", () => {
    expect(mayHaveIssuedCreditNote({}, { s1: "present" })).toBe(false);
    expect(mayHaveIssuedCreditNote({ s1: null }, { s1: "absent" })).toBe(false);
  });

  it("false when nothing changed — the re-save case", () => {
    expect(
      mayHaveIssuedCreditNote(
        { s1: "present", s2: "absent" },
        { s1: "present", s2: "absent" }
      )
    ).toBe(false);
  });

  it("true when a miss that may have been charged stops being a miss", () => {
    expect(mayHaveIssuedCreditNote({ s1: "absent" }, { s1: "cancelled_rain" })).toBe(true);
    expect(mayHaveIssuedCreditNote({ s1: "absent" }, { s1: "present" })).toBe(false);
  });

  it("false when a non-billable status changes to another non-billable one", () => {
    expect(mayHaveIssuedCreditNote({ s1: "cancelled_coach" }, { s1: "cancelled_rain" })).toBe(false);
    expect(mayHaveIssuedCreditNote({ s1: "cancelled_rain" }, { s1: "absent" })).toBe(false);
  });

  it("true if ANY student in the lesson made the transition", () => {
    expect(
      mayHaveIssuedCreditNote(
        { s1: "present", s2: "present", s3: "absent" },
        { s1: "present", s2: "absent", s3: "absent" }
      )
    ).toBe(true);
  });

  it("true for a whole lesson cancelled after invoicing", () => {
    expect(
      mayHaveIssuedCreditNote(
        { s1: "present", s2: "present", s3: "present" },
        { s1: "cancelled_rain", s2: "cancelled_rain", s3: "cancelled_rain" }
      )
    ).toBe(true);
  });

  it("ignores students absent from the save payload", () => {
    expect(mayHaveIssuedCreditNote({ s1: "present" }, {})).toBe(false);
  });
});
