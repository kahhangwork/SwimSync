import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { StudentRow } from "../types";

const { contact, inviteParent } = vi.hoisted(() => ({ contact: vi.fn(), inviteParent: vi.fn() }));
vi.mock("../dao/students.repo", () => ({ fetchStudentContact: contact }));
vi.mock("../dao/students.api", () => ({ inviteParent }));

import { useInvite } from "./useInvite";

const kai = { id: "s1", full_name: "Kai" } as StudentRow;
const lea = { id: "s2", full_name: "Lea" } as StudentRow;
const saved = (email: string | null) => ({ data: { provisional_contact_email: email }, error: null });
const later = () => {
  let release: (v: unknown) => void = () => {};
  return { answer: new Promise((r) => (release = r)), release: (v: unknown) => release(v) };
};
const mount = () => renderHook(() => useInvite(async () => {})).result;

beforeEach(() => vi.resetAllMocks());

it("starts with the email typed when the child was added, and sends to it", async () => {
  contact.mockResolvedValue(saved("mum@x.sg"));
  inviteParent.mockResolvedValue({ ok: true, json: { emailed: true } });
  const invite = mount();
  await act(async () => invite.current.open(kai));
  expect([contact.mock.calls, invite.current.inviteEmail]).toEqual([[["s1"]], "mum@x.sg"]);
  await act(() => invite.current.handleInviteParent());
  expect(inviteParent).toHaveBeenCalledWith("s1", "mum@x.sg");
});

it("never replaces what the admin has started to type", async () => {
  const slow = later();
  contact.mockReturnValue(slow.answer);
  const invite = mount();
  act(() => invite.current.open(kai));
  act(() => invite.current.setInviteEmail("d"));
  await act(async () => slow.release(saved("mum@x.sg")));
  expect(invite.current.inviteEmail).toBe("d");
});

it("one child's email never lands in another child's form", async () => {
  const slow = later();
  contact.mockReturnValueOnce(slow.answer).mockResolvedValueOnce(saved(null));
  const invite = mount();
  act(() => invite.current.open(kai));
  await act(async () => invite.current.open(lea));
  await act(async () => slow.release(saved("mum@x.sg")));
  expect([invite.current.inviting?.id, invite.current.inviteEmail]).toEqual(["s2", ""]);
});

it("closed and opened again for the same child: the older, slower answer never replaces the newer one", async () => {
  const slow = later();
  contact.mockReturnValueOnce(slow.answer).mockResolvedValueOnce(saved("dad@x.sg"));
  const invite = mount();
  act(() => invite.current.open(kai));
  act(() => invite.current.close());
  await act(async () => invite.current.open(kai));
  await act(async () => slow.release(saved("mum@x.sg")));
  expect(invite.current.inviteEmail).toBe("dad@x.sg");
});

it("opens empty when the saved email can't be read", async () => {
  contact.mockRejectedValue(new TypeError("Failed to fetch"));
  const invite = mount();
  await act(async () => invite.current.open(kai));
  expect([invite.current.inviting?.id, invite.current.inviteEmail]).toEqual(["s1", ""]);
});
