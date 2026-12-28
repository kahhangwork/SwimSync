import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LessonReviewProvider } from "./BillingRoutes";
import { useLessonReview } from "./LessonReview";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));
vi.mock("./PermissionsProvider", () => ({ usePermissions: () => ({ tenantId: "school" }) }));
afterEach(() => { cleanup(); rpc.mockReset(); });

const proof = "b".repeat(64);
const change = { kind: "balance", family: "Ava's family", credit: 35, debit: 0 };
const preview = { proof, recorded_by: ["Coach One"], package_id: null, confirmed: false,
  changes: [{ before: change, after: { ...change, credit: 0 } }] };
const args = { date: "2026-09-01" };
function Start() {
  const { enabled, review } = useLessonReview();
  return <button disabled={!enabled} onClick={async () => { await review("void", args); }}>Start</button>;
}
async function start() {
  rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: preview });
  render(<LessonReviewProvider><Start /></LessonReviewProvider>);
  await waitFor(() => expect(screen.getByText("Start").hasAttribute("disabled")).toBe(false));
  fireEvent.click(screen.getByText("Start"));
  await screen.findByText(/Coach One/);
}
it("requires explicit verification before voiding recorded attendance", async () => {
  await start();
  const confirm = screen.getByRole("button", { name: /confirm/i });
  expect(confirm.hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  rpc.mockResolvedValueOnce({ data: { ...preview, confirmed: true } });
  fireEvent.click(confirm);
  await waitFor(() => expect(rpc).toHaveBeenLastCalledWith("review_lesson_change", {
    p_school: "school", p_action: "void", p_args: args, p_seen: proof,
  }));
  await waitFor(() => expect(screen.queryByText(/Coach One/)).toBeNull());
});
it("cancels without submitting a confirmation", async () => {
  await start();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(rpc).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/Coach One/)).toBeNull();
});
it("reports a refused stale review without resubmitting", async () => {
  await start();
  fireEvent.click(screen.getByRole("checkbox"));
  rpc.mockResolvedValueOnce({ data: null, error: { code: "PV002", message: "private text" } });
  fireEvent.click(screen.getByRole("button", { name: /confirm/i }));
  await waitFor(() => expect(screen.queryByText(/Coach One/)).toBeNull());
  expect(rpc).toHaveBeenCalledTimes(3);
  expect(screen.queryByText(/private text/)).toBeNull();
});
it("does not permit old writes during a mode read error", async () => {
  rpc.mockRejectedValueOnce(new Error("offline"));
  render(<LessonReviewProvider><Start /></LessonReviewProvider>);
  expect((await screen.findByRole("alert")).textContent).toMatch(/billing rules/i);
  expect(screen.queryByText("Start")).toBeNull();
});
it("never reports a different package as successfully activated", async () => {
  const result = vi.fn();
  function Activate() {
    const { review } = useLessonReview();
    return <button onClick={async () => result(await review("activate", { package: "held" }))}>Activate</button>;
  }
  rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: preview })
    .mockResolvedValueOnce({ data: { ...preview, confirmed: true, package_id: "different" } });
  render(<LessonReviewProvider><Activate /></LessonReviewProvider>);
  fireEvent.click(await screen.findByText("Activate"));
  fireEvent.click(await screen.findByRole("button", { name: /confirm/i }));
  await waitFor(() => expect(result).toHaveBeenCalled());
  expect(result.mock.calls[0][0]).toMatchObject({ confirmed: false, packageId: null, error: expect.any(String) });
});
it("lets staff retry mode checks without enabling legacy writes", async () => {
  rpc.mockResolvedValueOnce({ error: { code: "offline" } }).mockResolvedValueOnce({ data: true });
  render(<LessonReviewProvider><Start /></LessonReviewProvider>);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect((await screen.findByText("Start")).hasAttribute("disabled")).toBe(false);
});
it.each([
  ["AB002", "Only open lessons can have a waiver reversed.", /after billing/i],
  ["40001", "private", /try again/i],
  ["PK001", "Ask an admin to review private in Holidays for 8 Sept before saving this lesson. Nothing was saved.", /Holidays/],
  ["PK003", "private", /end date/i],
  ["23514", "This family joined with a referral code.", /Referrals/],
  ["23514", "A lesson has already drawn from this package", /refund/i],
])("provides safe next steps for %s", async (code, message, expected) => {
  const result = vi.fn();
  function Carry() {
    const { review } = useLessonReview();
    return <button onClick={async () => result(await review("carry", {}))}>Carry</button>;
  }
  rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ error: { code, message } });
  render(<LessonReviewProvider><Carry /></LessonReviewProvider>);
  fireEvent.click(await screen.findByText("Carry"));
  await waitFor(() => expect(result).toHaveBeenCalled());
  expect(result.mock.calls[0][0].error).toMatch(expected);
});
it("requires a reload after a lost sale confirmation", async () => {
  const result = vi.fn();
  function Sell() {
    const { review } = useLessonReview();
    return <button onClick={async () => result(await review("sale", {}))}>Sell</button>;
  }
  rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: preview })
    .mockRejectedValueOnce(new Error("lost"));
  render(<LessonReviewProvider><Sell /></LessonReviewProvider>);
  fireEvent.click(await screen.findByText("Sell"));
  fireEvent.click(await screen.findByRole("button", { name: /confirm/i }));
  await waitFor(() => expect(result).toHaveBeenCalled());
  expect(result.mock.calls[0][0].error).toMatch(/may have been saved/i);
  fireEvent.click(screen.getByText("Sell"));
  await waitFor(() => expect(result).toHaveBeenCalledTimes(2));
  expect(rpc).toHaveBeenCalledTimes(3);
});
