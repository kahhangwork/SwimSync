import React from "react";
import { isHiddenFromAccessibility, render, screen } from "@testing-library/react-native";
import { Icon } from "./Icon";

it("a screen reader never reads an icon as part of a button's name", () => {
  render(<Icon name="rain" />);
  expect(isHiddenFromAccessibility(screen.root)).toBe(true);
});
