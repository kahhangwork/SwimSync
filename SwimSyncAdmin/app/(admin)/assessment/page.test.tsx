import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import AssessmentIndexPage from "./page";

const { retry } = vi.hoisted(() => ({ retry: vi.fn() }));
vi.mock("./domain/useAssessmentIndex", () => ({
  useAssessmentIndex: () => ({ since: "2026-12-01", rows: [], error: "The list changed.", retry }),
}));

it("can retry an inconsistent checklist without showing partial counts", () => {
  render(<AssessmentIndexPage />);
  expect(screen.getByText(/The list changed/)).toBeTruthy();
  expect(screen.queryByText(/changed\.\./)).toBeNull();
  expect(screen.queryByRole("table")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(retry).toHaveBeenCalledOnce();
});
