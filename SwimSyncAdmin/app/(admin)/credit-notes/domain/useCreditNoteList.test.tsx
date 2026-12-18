import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: { getAuthUser: vi.fn(), loadViewerProfile: vi.fn(), loadNotes: vi.fn(), countNotes: vi.fn() },
  rpc: { studentPackageCoverage: vi.fn(), voidCreditNote: vi.fn(), resendCreditNoteEmail: vi.fn() },
}));
vi.mock("../dao/creditNotes.repo", () => repo);
vi.mock("../dao/creditNotes.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useCreditNoteList test reached the real supabase client");
});

import { useCreditNoteList } from "./useCreditNoteList";
import { creditNoteEmailView } from "./creditNoteEmailState";
import { creditNoteVoidView } from "./creditNoteVoidState";
import type { CreditNoteRow, Viewer } from "../types";

function noteRow(id: string, tenantId: string) {
  return {
    id,
    reference_number: `CN-${id}`,
    amount: "20.00",
    reason: null,
    status: "available",
    applied_to_invoice_id: null,
    issued_at: "2026-12-01T02:00:00Z",
    student_name: "Kid",
    email_sent_at: null,
    credit_note_email_state: "UNSENT",
    tenant_id: tenantId,
    credit_applications: [],
    students: { id: "s1", full_name: "Kid" },
    parents: null,
  };
}

function authority(rows: CreditNoteRow[], viewer: Viewer) {
  return rows.map((r) => ({
    canResend: creditNoteEmailView(
      { emailState: r.email_state, status: r.status, appliedToInvoiceId: r.applied_to_invoice_id, hasApplications: r.has_applications, tenantId: r.tenant_id },
      viewer,
    ).canResend,
    canVoid: creditNoteVoidView({ status: r.status, hasLiveApplications: r.has_applications, tenantId: r.tenant_id }, viewer).canVoid,
  }));
}

beforeEach(() => {
  rpc.studentPackageCoverage.mockResolvedValue({ data: [], error: null });
  repo.getAuthUser.mockResolvedValue({ data: { user: { id: "me" } } });
  repo.loadNotes.mockResolvedValue({ data: [noteRow("1", "tenant-A"), noteRow("2", "tenant-A")], error: null });
  repo.countNotes.mockResolvedValue({ count: 2, error: null });
  repo.loadViewerProfile.mockImplementation(() => undefined);
});

describe("useCreditNoteList viewer authority comes from the viewer's own profile", () => {
  it("a platform admin with no tenant gets no resend or void on another business's notes", async () => {
    repo.loadViewerProfile.mockResolvedValue({ data: { role: "platform_admin", tenant_id: null, admin_disabled_at: null }, error: null });
    const h = renderHook(() => useCreditNoteList());
    await waitFor(() => expect(h.result.current.viewer.role).toBe("platform_admin"));
    await waitFor(() => expect(h.result.current.visible).toHaveLength(2));
    expect(h.result.current.viewer).toEqual({ role: "platform_admin", tenantId: null, adminDisabled: false });
    expect(authority(h.result.current.visible, h.result.current.viewer)).toEqual([
      { canResend: false, canVoid: false },
      { canResend: false, canVoid: false },
    ]);
  });

  it("a tenant admin of business B gets no resend or void on business A's notes", async () => {
    repo.loadViewerProfile.mockResolvedValue({ data: { role: "tenant_admin", tenant_id: "tenant-B", admin_disabled_at: null }, error: null });
    const h = renderHook(() => useCreditNoteList());
    await waitFor(() => expect(h.result.current.viewer.role).toBe("tenant_admin"));
    await waitFor(() => expect(h.result.current.visible).toHaveLength(2));
    expect(h.result.current.viewer.tenantId).toBe("tenant-B");
    expect(authority(h.result.current.visible, h.result.current.viewer).every((a) => !a.canResend && !a.canVoid)).toBe(true);
  });

  it("before the profile resolves the viewer is deny-by-default", async () => {
    repo.getAuthUser.mockReturnValue(new Promise(() => {}));
    const profiles = repo.loadViewerProfile.mock.calls.length;
    const h = renderHook(() => useCreditNoteList());
    await waitFor(() => expect(h.result.current.visible).toHaveLength(2));
    expect(h.result.current.viewer).toEqual({ role: null, tenantId: null, adminDisabled: true });
    expect(repo.loadViewerProfile.mock.calls.length - profiles).toBe(0);
  });
});
