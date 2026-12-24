import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NO_ACCESS, type AdminLevel } from "@/lib/permissions";

const h = vi.hoisted(() => ({ operations: "edit" as AdminLevel }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ perms: { levels: { ...NO_ACCESS, operations: h.operations } } }),
}));
vi.mock("./domain/useTrials", () => ({
  useTrials: () => ({ upcoming: [], past: [], loading: false, loadFailed: false, bookOpen: false, convertTarget: null, unpriced: [], covMap: new Map(), }),
}));
vi.mock("./ui/BookTrialModal", () => ({ BookTrialModal: () => null }));
vi.mock("./ui/ConvertTrialModal", () => ({ ConvertTrialModal: () => null }));

import TrialsPage from "./page";

it.each([["edit", 1], ["view", 0]] as const)("an empty page for a role that can %s has %i Book buttons, only ever in the drawing", (level, count) => {
  h.operations = level;
  render(<TrialsPage />);
  expect(screen.getByText("No trials booked.")).toBeTruthy();
  const drawing = document.querySelector("svg[viewBox='0 0 180 120']")!.parentElement!;
  const buttons = screen.queryAllByRole("button", { name: "Book a trial" });
  expect(buttons).toHaveLength(count);
  expect(buttons.every(button => drawing.contains(button))).toBe(true);
});
