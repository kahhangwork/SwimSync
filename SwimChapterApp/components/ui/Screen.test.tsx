import React from "react";
import { Platform, Text } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Screen } from "./Screen";

const CLOCK = 52;
const realOS = Platform.OS;

function styleOn(os: "ios" | "android" | "web") {
  Platform.OS = os;
  render(
    <SafeAreaInsetsContext.Provider value={{ top: CLOCK, bottom: 24, left: 0, right: 0 }}>
      <Screen testID="screen" className="flex-1">
        <Text>Payments</Text>
      </Screen>
    </SafeAreaInsetsContext.Provider>
  );
  expect(screen.getByText("Payments")).toBeTruthy();
  return screen.getByTestId("screen").props.style;
}

afterEach(() => {
  Platform.OS = realOS;
});

describe("Screen", () => {
  it.each(["android", "ios"] as const)("starts below the phone's clock on %s", (os) => {
    expect(styleOn(os)).toEqual([{ paddingTop: CLOCK }, undefined]);
  });

  it("adds nothing of its own on the web, where the browser's own safe area applies", () => {
    expect(styleOn("web")).toBeUndefined();
  });
});
