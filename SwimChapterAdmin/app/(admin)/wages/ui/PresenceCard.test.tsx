import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({ presenceQuestions: vi.fn(), answerPresence: vi.fn() }));
vi.mock("../dao/wages.rpc", () => rpc);
let wages = "edit";
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => ({ perms: { levels: { ...NO_ACCESS, wages } } }) }));

import { NO_ACCESS } from "@/lib/permissions";
import { usePresence } from "../domain/usePresence";
import { PresenceCard } from "./PresenceCard";

const question = (over: object = {}) => ({
  session_id: "s1", coach_id: "c1", coach_name: "Daniel Lim", class_title: "Little Fins", session_date: "2027-01-05", start_time: "15:45:00", rained: true, was_there: null, ...over,
});
const answers = (...rows: object[]) => rpc.presenceQuestions.mockResolvedValue({ data: rows, error: null });

function Page({ month = "2027-01" }: { month?: string }) {
  return <PresenceCard p={usePresence("t1", month)} />;
}
const open = async () => { const page = render(<Page />); await act(async () => {}); return page; };
const yes = "Yes: Daniel Lim, Tue, 5 Jan, 3:45 PM, Little Fins";
const no = yes.replace("Yes", "No");
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
  vi.resetAllMocks();
  wages = "edit";
  rpc.answerPresence.mockResolvedValue({ error: null });
});

it("shows nothing when no lesson needs an answer", async () => {
  answers();
  const { container } = await open();
  expect(container.textContent).toBe("");
});

it("names each lesson waiting, saves the answer and says to calculate again", async () => {
  answers(question(), question({ session_id: "s2", rained: false, was_there: true }));
  await open();
  expect(screen.getByText(/1 lesson is waiting for an answer/)).toBeTruthy();
  expect(screen.getByText("Tue, 5 Jan, 3:45 PM, Little Fins, rained out")).toBeTruthy();
  expect(screen.getByText("Was there")).toBeTruthy();
  answers(question({ was_there: false }));
  await act(async () => fireEvent.click(screen.getAllByRole("button", { name: no })[0]));
  expect(rpc.answerPresence.mock.calls).toEqual([["s1", false]]);
  expect(screen.getByText("Was not there")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("Calculate payroll");
  expect([button(yes).disabled, button(no).disabled]).toEqual([false, true]);
});

it("a refusal is shown and nothing claims to be saved", async () => {
  answers(question());
  rpc.answerPresence.mockResolvedValue({ error: { code: "LP001", message: "this lesson does not need an answer any more. Reload the page" } });
  await open();
  await act(async () => fireEvent.click(button(yes)));
  expect(screen.getByRole("alert").textContent).toContain("does not need an answer");
  expect(screen.queryByRole("status")).toBeNull();
});

it("a list that can't be read is never shown as nothing to answer", async () => {
  rpc.presenceQuestions.mockResolvedValue({ data: null, error: { message: "down" } });
  await open();
  expect(screen.getByRole("alert").textContent).toContain("Could not check which lessons need an answer");
});

it("View on Wages can read the answers but not give them", async () => {
  answers(question());
  wages = "view";
  await open();
  expect(screen.getByText("Not answered")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("changing the month asks for that month and drops the saved message", async () => {
  answers(question());
  const page = await open();
  await act(async () => fireEvent.click(button(yes)));
  expect(screen.getByRole("status")).toBeTruthy();
  let answer = (_: object) => {};
  rpc.presenceQuestions.mockReturnValue(new Promise((r) => { answer = r; }));
  page.rerender(<Page month="2027-02" />);
  expect(screen.queryByRole("button")).toBeNull();
  answer({ data: [question({ session_date: "2027-02-06" })], error: null });
  await act(async () => {});
  expect(rpc.presenceQuestions.mock.calls.at(-1)).toEqual(["t1", "2027-02"]);
  expect(screen.queryByRole("status")).toBeNull();
});
