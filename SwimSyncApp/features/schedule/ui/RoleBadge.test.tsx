import React from "react";
import { render, screen } from "@testing-library/react-native";
import { RoleBadge } from "./RoleBadge";

describe("RoleBadge", () => {
  it.each([
    ["cover", "Covering"],
    ["shadow", "Shadowing"],
    ["covered", "Covered"],
  ] as const)("role %s is a plain outlined tag, not a status tint", (role, label) => {
    render(<RoleBadge role={role} />);
    const text = screen.getByText(label);
    const box = text.parent!.parent!;
    const boxClass = String(box.props.className);
    expect(boxClass.split(/\s+/)).toEqual(expect.arrayContaining(["border", "border-border-strong", "bg-surface"]));
    expect(boxClass).not.toMatch(/status-/);
    expect(String(text.props.className)).not.toMatch(/status-/);
    expect(String(text.props.className)).toMatch(/\btext-ink-secondary\b/);
  });

  it("role owner renders nothing", () => {
    render(<RoleBadge role="owner" />);
    expect(screen.toJSON()).toBeNull();
  });
});
