import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Claim } from "./types";

const { rpc } = vi.hoisted(() => ({ rpc: { listClaims: vi.fn(), loadLiveBalances: vi.fn(), declineClaim: vi.fn() } }));
vi.mock("./dao/claims.rpc", () => rpc);
vi.mock("@/components/PageHeader", () => ({ PageHeader: () => null }));

import ClaimsPage from "./page";

const claim: Claim = {
  id: "c1", status: "pending", certainty: "confirmed", match_reason: "name", created_at: "2026-12-01T00:00:00Z", decided_at: null,
  claimed_name: "Ben Tan", claimed_dob: null, student_id: "s1", student_name: "Ethan Lim", student_dob: null, lessons: 3,
  parent_id: "p1", parent_name: "Mary Goh", parent_email: "goh@example.com", parent_phone: null,
};
const drawing = (container: HTMLElement) => container.querySelector("svg[viewBox='0 0 180 120']");
const initials = (container: HTMLElement) => [...container.querySelectorAll("[data-initials]")]
  .map(disc => [disc.getAttribute("data-initials"), disc.parentElement!.textContent]);

beforeEach(() => {
  rpc.listClaims.mockResolvedValue({ data: [], error: null });
  rpc.loadLiveBalances.mockResolvedValue({ data: [], error: null });
});

it("a waiting request draws initials beside the children and the parent", async () => {
  rpc.listClaims.mockResolvedValue({ data: [claim], error: null });
  const { container } = render(<ClaimsPage />);
  await screen.findByText("The parent says");
  expect(initials(container)).toEqual([["BT", "Ben Tan"], ["MG", "Mary Goh"], ["EL", "Ethan Lim"]]);
  expect(drawing(container)).toBeNull();
});

it("the approve box says earlier lessons in an open month are invoiced too", async () => {
  rpc.listClaims.mockResolvedValue({ data: [claim], error: null });
  render(<ClaimsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
  expect(screen.getByText(/invoiced for later lessons, and for earlier ones in any month you haven't closed yet/)).toBeTruthy();
});

it("a decided request keeps its sentence and gains initials", async () => {
  rpc.listClaims.mockResolvedValue({ data: [{ ...claim, status: "approved" }], error: null });
  const { container } = render(<ClaimsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Show decided requests (1)" }));
  expect(screen.getByText("Ethan Lim").closest("p")!.textContent).toBe("Ethan Lim linked to Mary Goh");
  expect(initials(container)).toEqual([["EL", "Ethan Lim"], ["MG", "Mary Goh"]]);
});

it("nothing waiting: the drawing, today's words and a way to the join code", async () => {
  const { container } = render(<ClaimsPage />);
  expect(screen.getByText("Loading…")).toBeTruthy();
  expect(drawing(container)).toBeNull();
  await screen.findByText("Nothing waiting.");
  expect(drawing(container)).toBeTruthy();
  screen.getByText("When a parent adds a child who looks like one already on your roster, their request appears here.");
  expect(screen.getByRole("link", { name: "Find your join code in Families" }).getAttribute("href")).toBe("/parents");
});

it("a failed load shows the error, and never says nothing is waiting", async () => {
  rpc.listClaims.mockResolvedValue({ data: null, error: { message: "Offline" } });
  const { container } = render(<ClaimsPage />);
  await screen.findByText("Offline");
  expect(drawing(container)).toBeNull();
  expect(screen.queryByText("Nothing waiting.")).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
});

it("a note about the last decision does not hide that nothing is left", async () => {
  rpc.listClaims.mockResolvedValueOnce({ data: [claim], error: null });
  rpc.declineClaim.mockResolvedValue({ error: { message: "Already decided." } });
  const { container } = render(<ClaimsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Not their child" }));
  await screen.findByText("Nothing waiting.");
  screen.getByText("Already decided.");
  expect(drawing(container)).toBeTruthy();
});
