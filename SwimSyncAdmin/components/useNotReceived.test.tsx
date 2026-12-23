import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi, type Mock } from "vitest";
import { NotReceivedModal, NotReceivedSaved } from "./NotReceived";
import { useNotReceived } from "./useNotReceived";

let save: Mock;
let reload: Mock;
const claim = { id: "inv-1", parent_name: "Mei Ling Tan", amount: 160, paid_claimed_at: "2026-12-23T01:02:03.123456+00:00" };

function Page() {
  const form = useNotReceived((id, at) => save(id, at), reload);
  return (
    <>
      <button onClick={() => form.open(claim)}>Open</button>
      <NotReceivedSaved form={form} />
      <NotReceivedModal form={form} after="The invoice goes back to unpaid." />
    </>
  );
}
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const title = () => screen.queryByRole("heading", { name: "Money not received?" });

beforeEach(async () => {
  save = vi.fn();
  reload = vi.fn();
  render(<Page />);
  await press("Open");
});

it("says what happens, and saves nothing on Go back", async () => {
  expect(title()!.closest("div.relative")!.textContent).toContain(
    "Mei Ling Tan will see that you haven\u2019t received S$160.00, and can pay or press \u201cI\u2019ve paid\u201d again. The invoice goes back to unpaid.");
  await press("Go back");
  expect(title()).toBeNull();
  expect(save).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
});

it("sends the claim time exactly as it was read, once, then refreshes", async () => {
  let settle!: (reply: unknown) => void;
  save.mockReturnValue(new Promise((resolve) => { settle = resolve; }));
  await press("Yes, not received");
  expect(screen.getByRole("button", { name: "Saving…" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Go back" })).toHaveProperty("disabled", true);
  await act(async () => settle({ error: null }));
  expect(save.mock.calls).toEqual([["inv-1", claim.paid_claimed_at]]);
  expect(title()).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("Saved. The parent can see it.");
  expect(reload).toHaveBeenCalledOnce();
});

it.each([
  ["refused", () => save.mockResolvedValue({ error: { code: "P0001", message: "this invoice is already paid" } }), "Not saved: this invoice is already paid."],
  ["unanswered", () => save.mockRejectedValue(new Error("offline")), "Could not reach the server. Go back to see whether this was saved."],
])("when %s, says so, offers no second try on the old claim, and refreshes on Go back", async (_how, fail, says) => {
  fail();
  await press("Yes, not received");
  expect(screen.getByRole("alert").textContent).toBe(says);
  expect(screen.queryByRole("button", { name: "Yes, not received" })).toBeNull();
  await press("Go back");
  expect(reload).toHaveBeenCalledOnce();
  expect(screen.queryByRole("status")).toBeNull();
});
