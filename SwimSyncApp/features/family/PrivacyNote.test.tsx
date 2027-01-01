import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));
const mockRecord = jest.fn<Promise<{ data: unknown; error: unknown }>, []>();
jest.mock("./dao/family.rpc", () => ({ closePrivacyNote: () => mockRecord() }));

import { useAppStore } from "@/store/useAppStore";
import { PrivacyNote } from "./ui/PrivacyNote";

const button = (name: string) => screen.getByRole("button", { name });
const settle = () => act(async () => {});

beforeEach(() => {
  jest.clearAllMocks();
  mockRecord.mockResolvedValue({ data: null, error: null });
  useAppStore.getState().clearSession();
});

describe("the Home note", () => {
  const OK = "OK, close the privacy policy note";

  it("shows only for a family who should be told, and goes once OK is saved", async () => {
    render(<PrivacyNote />);
    expect(screen.queryByText("We've updated our privacy policy, click here to see details")).toBeNull();
    act(() => useAppStore.getState().setPrivacyStep("note"));
    expect(screen.getByText("We've updated our privacy policy, click here to see details")).toBeTruthy();
    fireEvent.press(button("We've updated our privacy policy, click here to see details"));
    expect(mockPush).toHaveBeenCalledWith("/privacy");
    fireEvent.press(button(OK));
    await settle();
    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("We've updated our privacy policy, click here to see details")).toBeNull();
  });

  it("stays, and says so, when OK is not saved", async () => {
    mockRecord.mockResolvedValue({ data: null, error: { message: "offline" } });
    useAppStore.getState().setPrivacyStep("note");
    render(<PrivacyNote />);
    fireEvent.press(button(OK));
    await settle();
    expect(screen.getByText("That could not be saved. Try again.")).toBeTruthy();
    expect(screen.getByText("We've updated our privacy policy, click here to see details")).toBeTruthy();
  });
});
