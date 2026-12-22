import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { colourFor } from "@/lib/classColours";
import AssessClassPage from "./page";

const { state } = vi.hoisted(() => ({ state: { since: "2026-12-01", info: null as unknown } }));
vi.mock("./domain/useAssessClass", () => ({ useAssessClass: () => state }));
vi.mock("./ui/ClassProgressPanel", () => ({ ClassProgressPanel: () => null }));
vi.mock("./ui/ClassGridSection", () => ({ ClassGridSection: () => null }));

beforeEach(() => {
  state.info = null;
});

it("heads the page with the class colour and its name", () => {
  state.info = { title: "Sat 9am", day_of_week: "saturday", start_time: "09:00:00", location: null, tenant_id: "t1", colour: "rose" };
  render(<AssessClassPage />);
  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading.textContent).toMatch(/^Sat 9am · /);
  expect(heading.querySelector("[aria-hidden]")!.className).toContain(colourFor("rose").dot);
});

it("shows no colour before the class is known", () => {
  render(<AssessClassPage />);
  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading.textContent).toBe("Assess class");
  expect(heading.querySelector("[aria-hidden]")).toBeNull();
});
