import React from "react";
import { ScrollView } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { ChildSelector } from "./ChildSelector";

function tokens(s: unknown): string[] {
  return String(s ?? "").split(/\s+/).filter(Boolean);
}

function renderRow() {
  render(
    <ChildSelector
      loadingChildren={false}
      children={[{ id: "c1", full_name: "Anna Tan" }, { id: "c2", full_name: "Ben Tan" }] as any}
      selectedChildId="c1"
      setSelectedChildId={jest.fn()}
    />
  );
  return screen.UNSAFE_getByType(ScrollView);
}

describe("ChildSelector chip row on web", () => {
  it("the horizontal ScrollView does not grow: flex-grow-0", () => {
    const row = renderRow();
    expect(row.props.horizontal).toBe(true);
    expect(tokens(row.props.className)).toContain("flex-grow-0");
    expect(tokens(row.props.className)).not.toContain("flex-grow");
  });

  it("the chips keep their natural height: items-start", () => {
    const row = renderRow();
    expect(tokens(row.props.contentContainerClassName)).toContain("items-start");
    expect(screen.getByText("Anna")).toBeTruthy();
  });
});
