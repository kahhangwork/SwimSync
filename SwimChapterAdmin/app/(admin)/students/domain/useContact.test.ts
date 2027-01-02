import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";


const { repo, rpc } = vi.hoisted(() => ({
  repo: {
    fetchStudentContact: vi.fn(),
    countPendingClaims: vi.fn(() => Promise.resolve({ count: 0, error: null })),
    updateStudentContact: vi.fn(),
  },
  rpc: {
    setParentContact: vi.fn(() => Promise.resolve({ data: null, error: null })),
    unlinkParentFromStudent: vi.fn(() => Promise.resolve({ data: null, error: null })),
  },
}));
vi.mock("../dao/students.repo", () => repo);
vi.mock("../dao/students.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useContact test reached the real supabase client");
});

import { useContact } from "./useContact";

const kid = { id: "s1", full_name: "Kai" } as any;
const linked = {
  data: {
    provisional_contact_name: null, provisional_contact_phone: null, provisional_contact_email: null,
    parent_students: [{ parents: { id: "p1", profiles: { full_name: "Sarah Lmi", email: "s@x.sg", phone: "9123 456" } } }],
  },
  error: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  repo.fetchStudentContact.mockImplementation(() => Promise.resolve(linked));
});

describe("useContact — a linked parent", () => {
  it("loads the parent's name and phone into an edit keyed by parents.id", async () => {
    const { result } = renderHook(() => useContact(vi.fn(() => Promise.resolve())));
    await act(() => result.current.openContact(kid));
    expect(result.current.contactClaimed).toBe(true);
    expect(result.current.parentEdits.p1).toEqual({ name: "Sarah Lmi", phone: "9123 456" });
  });

  it("Save sends set_parent_contact — trimmed name, blank phone as NULL, no email — and reloads", async () => {
    const reload = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() => useContact(reload));
    await act(() => result.current.openContact(kid));
    act(() => result.current.setParentField("p1", "name", "  Sarah Lim "));
    act(() => result.current.setParentField("p1", "phone", "  "));
    await act(() => result.current.saveParent("p1"));
    expect(rpc.setParentContact).toHaveBeenCalledWith("p1", "Sarah Lim", null);
    expect(result.current.parentSaved).toBe("p1");
    expect(reload).toHaveBeenCalled();
  });

  it("a blank name sends nothing", async () => {
    const { result } = renderHook(() => useContact(vi.fn(() => Promise.resolve())));
    await act(() => result.current.openContact(kid));
    act(() => result.current.setParentField("p1", "name", "   "));
    await act(() => result.current.saveParent("p1"));
    expect(rpc.setParentContact).not.toHaveBeenCalled();
    expect(result.current.parentError?.id).toBe("p1");
  });

  it("Unlink sends unlink_parent_from_student for that parent and child, reloads, and re-reads the contact", async () => {
    const reload = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() => useContact(reload));
    await act(() => result.current.openContact(kid));
    repo.fetchStudentContact.mockImplementation(() =>
      Promise.resolve({ data: { ...linked.data, parent_students: [] }, error: null })
    );
    await act(() => result.current.unlinkParent("p1"));
    expect(rpc.unlinkParentFromStudent).toHaveBeenCalledWith("p1", "s1");
    expect(reload).toHaveBeenCalled();
    expect(repo.fetchStudentContact).toHaveBeenCalledTimes(2);
    expect(result.current.contactClaimed).toBe(false);
  });

  it("a refused unlink shows the server's reason on that parent and keeps the link", async () => {
    rpc.unlinkParentFromStudent.mockImplementationOnce(() =>
      Promise.resolve({ data: null, error: { message: "This link cannot be removed: Kai has already been billed" } }) as any
    );
    const { result } = renderHook(() => useContact(vi.fn(() => Promise.resolve())));
    await act(() => result.current.openContact(kid));
    await act(() => result.current.unlinkParent("p1"));
    expect(result.current.parentError).toEqual({ id: "p1", message: "This link cannot be removed: Kai has already been billed" });
    expect(result.current.contactClaimed).toBe(true);
  });
});

describe("useContact — an unclaimed child", () => {
  const unclaimed = {
    data: {
      provisional_contact_name: "Old Mum", provisional_contact_phone: "9000 0000", provisional_contact_email: "old@x.sg",
      parent_students: [],
    },
    error: null,
  };

  it("Save sends exactly the three provisional_contact_* keys, blanks as null, and nothing from the child row", async () => {
    repo.fetchStudentContact.mockImplementation(() => Promise.resolve(unclaimed));
    repo.updateStudentContact.mockImplementation(() => Promise.resolve({ data: null, error: null }));
    const { result } = renderHook(() => useContact(vi.fn(() => Promise.resolve())));
    await act(() => result.current.openContact({ id: "s1", full_name: "Kai", date_of_birth: "2018-01-01", tenant_id: "t1" } as any));
    expect(result.current.contactClaimed).toBe(false);
    act(() => result.current.setContactName("  Mei Tan "));
    act(() => result.current.setContactPhone("   "));
    act(() => result.current.setContactEmail("mei@x.sg"));
    await act(() => result.current.handleSaveContact());
    expect(repo.updateStudentContact).toHaveBeenCalledTimes(1);
    const [id, payload] = repo.updateStudentContact.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(id).toBe("s1");
    expect(Object.keys(payload).sort()).toEqual([
      "provisional_contact_email", "provisional_contact_name", "provisional_contact_phone",
    ]);
    expect(payload).toStrictEqual({
      provisional_contact_name: "Mei Tan",
      provisional_contact_phone: null,
      provisional_contact_email: "mei@x.sg",
    });
    expect(result.current.contactFor).toBeNull();
  });
});

it("keeps an unchanged legacy number while correcting a name but rejects a new partial number",async()=>{
  const {result}=renderHook(()=>useContact(vi.fn(async()=>{})));
  await act(()=>result.current.openContact(kid));
  act(()=>result.current.setParentField("p1","name","Sarah Lim"));
  await act(()=>result.current.saveParent("p1"));
  expect(rpc.setParentContact).toHaveBeenCalledWith("p1","Sarah Lim","9123 456");
  act(()=>result.current.setParentField("p1","phone","964"));
  await act(()=>result.current.saveParent("p1"));
  expect(rpc.setParentContact).toHaveBeenCalledTimes(1);
  expect(result.current.parentError?.message).toMatch(/valid phone/);
});

it("preserves the exact provisional phone on a name-only edit", async () => {
  repo.fetchStudentContact.mockResolvedValueOnce({
    data: { ...linked.data, provisional_contact_phone: " 964 ", parent_students: [] }, error: null,
  });
  repo.updateStudentContact.mockResolvedValueOnce({ error: null });
  const { result } = renderHook(() => useContact(vi.fn(async () => {})));
  await act(() => result.current.openContact(kid));
  act(() => result.current.setContactName("Pat"));
  await act(() => result.current.handleSaveContact());
  expect(repo.updateStudentContact).toHaveBeenCalledWith("s1", expect.objectContaining({
    provisional_contact_phone: " 964 ",
  }));
});
