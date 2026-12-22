import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NO_ACCESS, type AdminLevel } from "@/lib/permissions";

const h = vi.hoisted(() => ({ operations: "edit" as AdminLevel }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ perms: { levels: { ...NO_ACCESS, operations: h.operations } } }),
}));
vi.mock("./domain/useMakeups", () => ({
  useMakeups: () => ({ upcoming: [], past: [], loading: false, loadFailed: false, bookOpen: false, convertTarget: null,  }),
}));
vi.mock("./ui/BookMakeupModal", () => ({ BookMakeupModal: () => null }));

import MakeupsPage from "./page";

it.each([["edit", true], ["view", false]] as const)("an empty page for a role that can %s has one Book button, in the drawing: %s", (level, inDrawing) => {
  h.operations = level;
  render(<MakeupsPage />);
  expect(screen.getByText("No make-ups booked.")).toBeTruthy();
  const drawing = document.querySelector("svg[viewBox='0 0 180 120']")!.parentElement!;
  expect(drawing.contains(screen.getByRole("button", { name: "Book a make-up" }))).toBe(inDrawing);
});
