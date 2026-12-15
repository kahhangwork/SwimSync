import { describe, it, expect, vi, beforeEach } from "vitest";


const { log } = vi.hoisted(() => ({ log: [] as unknown[][] }));

vi.mock("@/lib/supabase", () => {
  const chain: any = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") return undefined;
        return (...args: unknown[]) => {
          log.push([String(prop), ...args]);
          return chain;
        };
      },
    }
  );
  return { supabase: chain };
});

import { loadNotes } from "./creditNotes.repo";
import { ROW_LIMIT } from "../constants";

const COLS =
  "id, reference_number, amount, reason, status, applied_to_invoice_id, issued_at, student_name, email_sent_at, credit_note_email_state, tenant_id, credit_applications(credit_note_id, reversed_at), students(id, full_name), ";

beforeEach(() => {
  log.length = 0;
});

describe("loadNotes — the credit-note list (money)", () => {
  it("no search reads every money column and the live-application embed, LEFT-joined", () => {
    loadNotes("", "parent");
    expect(log).toEqual([
      ["from", "credit_notes"],
      ["select", `${COLS}parents(profiles(full_name))`],
      ["order", "issued_at", { ascending: false }],
      ["limit", ROW_LIMIT],
    ]);
  });

  it("a parent search inner-joins the searched embed and filters in the DB", () => {
    loadNotes("mum", "parent");
    expect(log).toEqual([
      ["from", "credit_notes"],
      ["select", `${COLS}parents!inner(profiles!inner(full_name))`],
      ["order", "issued_at", { ascending: false }],
      ["limit", ROW_LIMIT],
      ["ilike", "parents.profiles.full_name", "%mum%"],
    ]);
  });

  it("a reference search filters the base column, embeds left plain", () => {
    loadNotes("CN-1", "reference");
    expect(log).toEqual([
      ["from", "credit_notes"],
      ["select", `${COLS}parents(profiles(full_name))`],
      ["order", "issued_at", { ascending: false }],
      ["limit", ROW_LIMIT],
      ["ilike", "reference_number", "%CN-1%"],
    ]);
  });
});
