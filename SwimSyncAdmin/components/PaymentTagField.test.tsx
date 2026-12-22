import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PaymentTagField } from "./PaymentTagField";

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => h.rpc(...args) } }));

const student = { id: "s1", full_name: "Mia Tan" };
let onSaved = vi.fn();
const field = (canEdit = true, tag: "monthly" | "package" = "monthly") => (
  <PaymentTagField student={student} tag={tag} canEdit={canEdit} onSaved={onSaved} />
);
const select = () => screen.getByLabelText<HTMLSelectElement>("Payment tag for Mia Tan");

beforeEach(() => {
  h.rpc = vi.fn();
  onSaved = vi.fn();
});
afterEach(cleanup);

it("shows a plain word to a role that can't change it", () => {
  render(field(false, "package"));
  expect(screen.getByText("Package")).toBeTruthy();
  expect(screen.queryByRole("combobox")).toBeNull();
});

it("saves one choice once, and reports it only after the database agrees", async () => {
  let answer!: (value: { status: number; error: null }) => void;
  h.rpc.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  render(field());
  fireEvent.change(select(), { target: { value: "package" } });
  expect(select().disabled).toBe(true);
  expect(onSaved).not.toHaveBeenCalled();
  answer({ status: 204, error: null });
  await waitFor(() => expect(onSaved).toHaveBeenCalledExactlyOnceWith("package"));
  expect(h.rpc.mock.calls).toEqual([["set_student_payment_tag", { p_student_id: "s1", p_tag: "package" }]]);
});

it.each([
  ["a refusal", { status: 403, error: { message: "Only an admin who can change Billing can." } }, /^Not saved\. Only an admin who can change Billing can\.$/],
  ["a dropped connection", { status: 0, error: { message: "TypeError: Failed to fetch" } }, /^The connection dropped, so this may not have saved\./],
  ["a server that gave no answer", { status: 504, error: { message: "upstream timed out" } }, /^The connection dropped, so this may not have saved\./],
])("puts the old tag back and says so after %s", async (_name, reply, words) => {
  h.rpc.mockResolvedValue(reply);
  render(field());
  fireEvent.change(select(), { target: { value: "package" } });
  expect((await screen.findByRole("alert")).textContent).toMatch(words);
  expect([select().value, select().disabled, onSaved.mock.calls.length]).toEqual(["monthly", false, 0]);
});

it("can be changed straight back before the page has reloaded", async () => {
  h.rpc.mockResolvedValue({ status: 204, error: null });
  render(field());
  fireEvent.change(select(), { target: { value: "package" } });
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith("package"));
  fireEvent.change(select(), { target: { value: "monthly" } });
  await waitFor(() => expect(onSaved).toHaveBeenLastCalledWith("monthly"));
  expect(h.rpc.mock.calls.map(([, args]) => args.p_tag)).toEqual(["package", "monthly"]);
});
