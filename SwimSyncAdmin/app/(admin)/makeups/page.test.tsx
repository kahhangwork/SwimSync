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

it.each([["edit", 1], ["view", 0]] as const)("an empty page for a role that can %s has %i Book buttons, only ever in the drawing", (level, count) => {
  h.operations = level;
  render(<MakeupsPage />);
  expect(screen.getByText("No make-ups booked.")).toBeTruthy();
  const drawing = document.querySelector("svg[viewBox='0 0 180 120']")!.parentElement!;
  const buttons = screen.queryAllByRole("button", { name: "Book a make-up" });
  expect(buttons).toHaveLength(count);
  expect(buttons.every(button => drawing.contains(button))).toBe(true);
});
