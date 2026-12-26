import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { YearReview } from "./YearReview";

const api = vi.hoisted(() => ({ year: vi.fn(), confirm: vi.fn() }));
vi.mock("../dao/holidays.repo", () => ({ checkYear: api.year, confirmYear: api.confirm }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
it("confirms the server year without editing holidays, even if the school operates on them", async () => {
  api.year.mockResolvedValueOnce({ data: 2027, error: null }).mockResolvedValueOnce({ data: null, error: null });
  api.confirm.mockResolvedValueOnce({ error: null });
  render(<YearReview school="school" />);
  fireEvent.click(await screen.findByRole("button", { name: "Confirm 2027 holidays" }));
  await waitFor(() => expect(api.confirm).toHaveBeenCalledWith("school", 2027));
  await screen.findByText(/2027 holidays confirmed/);
  expect(api.year).toHaveBeenCalledTimes(2);
});
it("does not confirm stale years and shows the fresh task after midnight", async () => {
  api.year.mockResolvedValueOnce({ data: 2026 }).mockResolvedValueOnce({ data: 2027 });
  api.confirm.mockResolvedValueOnce({ error: { code: "22023" } });
  render(<YearReview school="school" />);
  fireEvent.click(await screen.findByRole("button", { name: "Confirm 2026 holidays" }));
  await screen.findByRole("button", { name: "Confirm 2027 holidays" });
  expect(screen.queryByText(/2026 holidays confirmed/)).toBeNull();
});
it("keeps an unsuccessful read visible with retry", async () => {
  api.year.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ data: 2027 });
  render(<YearReview school="school" />);
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await screen.findByRole("button", { name: "Confirm 2027 holidays" });
});
