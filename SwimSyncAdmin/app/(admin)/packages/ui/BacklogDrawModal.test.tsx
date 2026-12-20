import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BacklogDrawModal } from "./BacklogDrawModal";
import type { BacklogDraw } from "../domain/useBacklogDraw";

const { read, choices } = vi.hoisted(() => ({ read: vi.fn(), choices: vi.fn() }));
vi.mock("../dao/backlogPage.rpc", () => ({ fetchBacklogPage: read, fetchBacklogChoices: choices }));

const rows = Array.from({ length: 51 }, (_, index) => ({
  id: index + ":s1", lesson_session_id: String(index), class_id: "c" + index, student_id: "s1",
  session_date: "2026-09-15", start_time: "07:00:00", student_name: "Ava", class_title: "Class " + index,
  funding_package_id: "p1", funding_package_name: "Pack", funds_this: true,
}));
const summary = { total: 51, thisPackage: 51, otherPackage: 0, adhoc: 0 };
const initialPage = { rows: rows.slice(0, 50), offset: 0, revision: "a".repeat(64), total: 51, scopeTotal: 51, summary };
const last = { ...initialPage, offset: 50, rows: rows.slice(50) };
const setupPaged = () => {
  const draw = vi.fn();
  const form: BacklogDraw = {
    backlog: { initialPage, packageId: "p1", packageName: "Pack", drawn: null, error: null, source: "check" },
    drawing: false, checking: null, draw, dismiss: vi.fn(), offer: vi.fn(), check: vi.fn(),
  };
  render(<BacklogDrawModal form={form} />);
  return draw;
};
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  read.mockReset().mockImplementation(async (_id, { offset }) => offset ? last : initialPage);
  choices.mockReset().mockResolvedValue({ ...initialPage, rows: [], total: 0 });
});

it("pages separate same-day sessions and retains the whole-purchase summary and draw", async () => {
  const draw = setupPaged();
  await screen.findByText("1–50 of 51");
  expect(screen.getAllByText("Ava")).toHaveLength(50);
  click("Next");
  await screen.findByText("51–51 of 51");
  expect(screen.getByText(/Class 50/)).toBeTruthy();
  expect(screen.getByTestId("backlog-summary").textContent).toContain("51 lessons");
  expect(screen.getByText(/all .*lessons/i)).toBeTruthy();
  click("Draw from package");
  expect(draw).toHaveBeenCalledOnce();
});

it("offers filters for every data column", async () => {
  setupPaged();
  await screen.findByText("1–50 of 51");
  click("Filters");
  expect(screen.getAllByRole("option")).toHaveLength(4);
  await waitFor(() => expect(choices).toHaveBeenCalled());
});

it.each(["changed", "failed"])("blocks the draw on a %s page", async mode => {
  read.mockImplementation(async (_id, { offset }) => {
    if (!offset) return initialPage;
    if (mode === "failed") throw new Error("offline");
    return { ...last, summary: { ...summary, thisPackage: 50, adhoc: 1 } };
  });
  const draw = setupPaged();
  await screen.findByText("1–50 of 51");
  click("Next");
  await screen.findByRole("alert");
  const button = screen.queryByRole("button", { name: "Draw from package" });
  if (button) fireEvent.click(button);
  expect(draw).not.toHaveBeenCalled();
});

function setup(backlog: Partial<NonNullable<BacklogDraw["backlog"]>> = {}, drawing = false) {
  const preview = {
    ...initialPage,
    total: 2, scopeTotal: 2,
    rows: [rows[0], { ...rows[1], id: "1:s2", student_id: "s2", student_name: "Ben",
      funds_this: false, funding_package_id: null, funding_package_name: null }],
    summary: { total: 2, thisPackage: 1, otherPackage: 0, adhoc: 1 },
  };
  read.mockResolvedValue(preview);
  const form: BacklogDraw = {
    backlog: {
      packageId: "p1",
      packageName: "10 lessons",
      initialPage: preview,
      drawn: null,
      error: null,
      source: "activation",
      ...backlog,
    },
    drawing,
    checking: null,
    offer: vi.fn(),
    check: vi.fn(),
    draw: vi.fn(),
    dismiss: vi.fn(),
  };
  render(<BacklogDrawModal form={form} />);
  return form;
}

describe("BacklogDrawModal", () => {
  it("offers both answers and says who pays each lesson", async () => {
    const form = setup();
    expect(screen.getByText(/2 lessons since its start date were marked/)).toBeTruthy();
    expect(screen.getByText("1 lesson from this package")).toBeTruthy();
    expect(screen.getByText(/1 lesson no package can cover/)).toBeTruthy();
    expect(await screen.findByText("this package")).toBeTruthy();
    expect(screen.getByText("stays ad-hoc")).toBeTruthy();

    fireEvent.click(screen.getByText("Draw from package"));
    expect(form.draw).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Keep as ad-hoc"));
    expect(form.dismiss).toHaveBeenCalledTimes(1);
  });

  it("while drawing, both answers are locked", () => {
    setup({}, true);
    expect((screen.getByText("Drawing…").closest("button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText("Keep as ad-hoc").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("after a draw: the draw's count and only Close", () => {
    setup({ drawn: 1 });
    expect(screen.getByTestId("backlog-drawn").textContent).toBe("Drew 1 lesson from the family's packages.");
    expect(screen.queryByText("Draw from package")).toBeNull();
    expect(screen.queryByText("Keep as ad-hoc")).toBeNull();
    expect(screen.getByText("Close")).toBeTruthy();
  });

  it("a check from the Held table words the question as a check, not an activation", () => {
    setup({ source: "check" });
    expect(screen.getByText(/2 lessons marked since/)).toBeTruthy();
    expect(screen.queryByText(/is active/)).toBeNull();
    expect(screen.getByText("Draw from package")).toBeTruthy();
    expect(screen.getByText("Keep as ad-hoc")).toBeTruthy();
  });

  it("a check that found nothing says so, with Close only", () => {
    const form = setup({ source: "check", initialPage: {
      ...initialPage, rows: [], total: 0, scopeTotal: 0,
      summary: { total: 0, thisPackage: 0, otherPackage: 0, adhoc: 0 },
    } });
    expect(screen.getByTestId("backlog-empty").textContent).toMatch(/Nothing to draw/);
    expect(screen.queryByText("Draw from package")).toBeNull();
    expect(screen.queryByText("Keep as ad-hoc")).toBeNull();
    fireEvent.click(screen.getByText("Close"));
    expect(form.dismiss).toHaveBeenCalledTimes(1);
  });

  it("a refusal shows the DB's words and keeps both answers", () => {
    setup({ error: "this business does not draw packages at marking yet" });
    expect(screen.getByRole("alert").textContent).toBe("this business does not draw packages at marking yet");
    expect(screen.getByText("Draw from package")).toBeTruthy();
  });
});
