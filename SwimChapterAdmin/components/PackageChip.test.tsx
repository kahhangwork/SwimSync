import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PackageChip } from "@/components/PackageChip";

const pkg = (lessonsRemaining: number | null) => ({
  coverage: "package" as const,
  lessonsRemaining,
});

describe("PackageChip", () => {
  it("renders nothing when there is no coverage row (unclaimed child / failed RPC)", () => {
    const { container } = render(<PackageChip coverage={undefined} />);
    expect(container.innerHTML).toBe("");
  });

  it('says "Package · N left" for a covered child', () => {
    render(<PackageChip coverage={pkg(8)} />);
    const chip = screen.getByText("Package · 8 left");
    expect(chip.className).toContain("bg-status-success-bg");
  });

  it('says "Ad-hoc" for an uncovered child', () => {
    render(
      <PackageChip coverage={{ coverage: "ad_hoc", lessonsRemaining: null }} />
    );
    const chip = screen.getByText("Ad-hoc");
    expect(chip.className).toContain("bg-status-neutral-bg");
  });

  it("renders the mixed state (unreachable today, honest if it ever isn't)", () => {
    render(
      <PackageChip coverage={{ coverage: "mixed", lessonsRemaining: 4 }} />
    );
    expect(screen.queryByText("Mixed · 4 left")).not.toBeNull();
  });

  it("renders an exhausted package as 0 left, not ad-hoc", () => {
    render(<PackageChip coverage={pkg(0)} />);
    expect(screen.queryByText("Package · 0 left")).not.toBeNull();
  });

  it("is always Success-toned — no threshold styling remains", () => {
    render(<PackageChip coverage={pkg(1)} />);
    expect(screen.getByText("Package · 1 left").className).toContain(
      "bg-status-success-bg"
    );
  });
});
