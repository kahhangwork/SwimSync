import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { ClassToolbar } from "./ClassToolbar";

type Props = ComponentProps<typeof ClassToolbar>;

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    search: "",
    onSearch: vi.fn(),
    locationOptions: [],
    locationFilter: "",
    onLocationFilter: vi.fn(),
    showRetired: false,
    onShowRetired: vi.fn(),
    retiredCount: 0,
    loading: false,
    capped: false,
    retireError: null,
    retireFor: null,
    ...over,
  };
  render(<ClassToolbar {...props} />);
}

describe("ClassToolbar — the top-level restore banner", () => {
  it("shows the error when no retire modal is open", () => {
    setup({ retireError: "Could not restore: network", retireFor: null });
    expect(screen.getByText("Could not restore: network")).toBeTruthy();
  });

  it("stays hidden while a retire modal is open, where the retire refusal renders instead", () => {
    setup({ retireError: "This class has unbilled lessons", retireFor: { id: "c1" } });
    expect(screen.queryByText("This class has unbilled lessons")).toBeNull();
  });
});
