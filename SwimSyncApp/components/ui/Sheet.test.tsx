import React from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Sheet } from "./Sheet";

function paddingBottomWith(bottom: number) {
  render(
    <SafeAreaInsetsContext.Provider value={{ top: 24, bottom, left: 0, right: 0 }}>
      <Sheet title="Pay" onClose={jest.fn()}>
        <Text>See each lesson</Text>
      </Sheet>
    </SafeAreaInsetsContext.Provider>
  );
  expect(screen.getByText("See each lesson")).toBeTruthy();
  return StyleSheet.flatten(screen.UNSAFE_getByType(ScrollView).props.contentContainerStyle)?.paddingBottom;
}

describe("Sheet", () => {
  it("ends above the phone's own bottom buttons", () => {
    expect(paddingBottomWith(48)).toBe(24 + 48);
  });

  it("keeps its usual space where the phone or browser has none", () => {
    expect(paddingBottomWith(0)).toBe(24);
  });
});
