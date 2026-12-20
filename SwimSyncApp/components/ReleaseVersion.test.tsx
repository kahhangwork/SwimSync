import React from "react";
import { render, screen, act } from "@testing-library/react-native";
import { ReleaseVersion } from "./ReleaseVersion";

let mockFocus: () => void;
jest.mock("expo-router", () => ({
  useFocusEffect: (fn: () => void) => {
    mockFocus = fn;
    require("react").useEffect(fn, [fn]);
  },
}));

it("refreshes on screen focus and preserves the build offline", async () => {
  const spy = jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ version: "v1.0.1" }),
    } as Response)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ version: "v1.0.2" }),
    } as Response)
    .mockRejectedValue(new Error("offline"));
  try {
    render(<ReleaseVersion build="abc12345" />);
    await screen.findByText(/Live v1.0.1/);
    act(() => {
      mockFocus();
    });
    await screen.findByText(/Live v1.0.2/);
    act(() => {
      mockFocus();
    });
    await screen.findByText(/Live unavailable/);
    expect(screen.getByText(/Build abc12345/)).toBeTruthy();
  } finally {
    spy.mockRestore();
  }
});
