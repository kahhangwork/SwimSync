import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import AssessmentIndexPage from "./page";

const { retry, state } = vi.hoisted(() => ({ retry: vi.fn(), state: { current: {} as object } }));
vi.mock("./domain/useAssessmentIndex", () => ({
  useAssessmentIndex: () => ({ since: "2026-12-01", rows: [], error: "The list changed.", retry, ...state.current }),
}));

it("can retry an inconsistent checklist without showing partial counts", () => {
  render(<AssessmentIndexPage />);
  expect(screen.getByText(/The list changed/)).toBeTruthy();
  expect(screen.queryByText(/changed\.\./)).toBeNull();
  expect(screen.queryByRole("table")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(retry).toHaveBeenCalledOnce();
});

it("keeps the date box in place while the list reloads, so typing a date isn't cut short", () => {
  state.current = { error: null, loading: false, outstanding: 0, today: null, setSince: vi.fn() };
  const { rerender } = render(<AssessmentIndexPage />);
  const box = screen.getByLabelText("Assessing since");
  state.current = { ...state.current, loading: true };
  rerender(<AssessmentIndexPage />);
  expect(screen.getByLabelText("Assessing since")).toBe(box);
});
