import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Header } from "./Header";

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));

it("shows the attendance scope on request", () => {
  render(<Header />);
  expect(screen.queryByText(/upcoming lessons/i)).toBeNull();
  fireEvent.press(screen.getByLabelText("About Attendance"));
  expect(screen.getByText(/upcoming lessons/i)).toBeTruthy();
  fireEvent.press(screen.getByLabelText("Close help"));
  expect(screen.getByText("Attendance")).toBeTruthy();
});
