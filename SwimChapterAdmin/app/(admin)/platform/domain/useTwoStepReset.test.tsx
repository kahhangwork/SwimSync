import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { TenantAdminOption } from "../types";

const { rpc } = vi.hoisted(() => ({ rpc: { tenantAdmins: vi.fn(), resetTwoStep: vi.fn() } }));
vi.mock("../dao/platform.rpc", () => rpc);

import { TwoStepResetModal } from "../ui/TwoStepResetModal";
import { useTwoStepReset } from "./useTwoStepReset";

const admin = (id: string): TenantAdminOption => ({ profile_id: id, email: `${id}@x.test`, full_name: id, is_owner: id === "Olive", is_disabled: false });
const ALPHA = { tenantId: "ta", tenantName: "Alpha Swim" };
const BRAVO = { tenantId: "tb", tenantName: "Bravo Swim" };
const said = vi.fn();
let open: (t: typeof ALPHA) => Promise<void>;

function Screen() {
  const reset = useTwoStepReset(said);
  open = reset.open;
  return <TwoStepResetModal reset={reset} />;
}
const button = () => screen.getByRole("button", { name: "Reset two-step sign-in" }) as HTMLButtonElement;
const choose = (who: string, approver: string) => {
  fireEvent.change(screen.getByLabelText("Admin"), { target: { value: who } });
  fireEvent.change(screen.getByLabelText("Approved by"), { target: { value: approver } });
};

beforeEach(() => {
  vi.resetAllMocks();
  rpc.tenantAdmins.mockResolvedValue({ data: [admin("Olive"), admin("Cora")], error: null });
  rpc.resetTwoStep.mockResolvedValue({ error: null });
});

it("needs a person and an approver, then resets that person and says so", async () => {
  render(<Screen />);
  await act(() => open(ALPHA));
  expect(button().disabled).toBe(true);
  choose("Cora", "   ");
  expect(button().disabled).toBe(true);
  choose("Cora", " Olive ");
  await act(async () => void fireEvent.click(button()));
  expect(rpc.resetTwoStep.mock.calls).toEqual([["Cora", "Olive"]]);
  expect(said).toHaveBeenCalledWith("Two-step sign-in was reset for Cora@x.test. They're signed out everywhere.");
  expect(screen.queryByLabelText("Approved by")).toBeNull();
});

it("a refusal stays on screen and claims nothing", async () => {
  rpc.resetTwoStep.mockResolvedValue({ error: { message: "That admin has no authenticator to remove." } });
  render(<Screen />);
  await act(() => open(ALPHA));
  choose("Cora", "Olive");
  await act(async () => void fireEvent.click(button()));
  expect(screen.getByRole("alert").textContent).toBe("That admin has no authenticator to remove.");
  expect(said).not.toHaveBeenCalled();
});

it("one school's late list never lands in another's window", async () => {
  let late!: (v: unknown) => void;
  rpc.tenantAdmins.mockImplementation((id: string) =>
    id === "ta" ? new Promise((r) => (late = r)) : Promise.resolve({ data: [admin("Bea")], error: null }));
  render(<Screen />);
  let first!: Promise<void>;
  act(() => void (first = open(ALPHA)));
  await act(() => open(BRAVO));
  await act(async () => {
    late({ data: [admin("Cora")], error: null });
    await first;
  });
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose the admin…", "Bea"]);
});

it("can't be closed while a reset is being sent, so its answer never lands in another school's window", async () => {
  let answer!: (v: unknown) => void;
  rpc.resetTwoStep.mockReturnValue(new Promise((r) => (answer = r)));
  render(<Screen />);
  await act(() => open(ALPHA));
  choose("Cora", "Olive");
  act(() => void fireEvent.click(button()));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.getByRole("heading", { name: "Reset two-step sign-in — Alpha Swim" })).toBeTruthy();
  await act(async () => answer({ error: { message: "Refused." } }));
  expect(screen.getByRole("alert").textContent).toBe("Refused.");
});
