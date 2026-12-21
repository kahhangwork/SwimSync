import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PolicyCard } from "./PolicyCard";

let wages: string;
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ perms: { levels: { wages } } }),
}));

it.each(["view", "edit"])("gates policy controls for %s and during a save", level => {
  wages = level;
  const props = { rainPays: true, runDay: 10, setRainPays: vi.fn(), setRunDay: vi.fn(), updateTenant: vi.fn() };
  const { rerender } = render(<PolicyCard {...props} busy={false} />);
  expect(screen.getByRole("checkbox")).toHaveProperty("disabled", level !== "edit");
  expect(screen.getByRole("spinbutton")).toHaveProperty("disabled", level !== "edit");
  rerender(<PolicyCard {...props} busy />);
  expect(screen.getByRole("checkbox")).toHaveProperty("disabled", true);
  expect(screen.getByRole("spinbutton")).toHaveProperty("disabled", true);
});
