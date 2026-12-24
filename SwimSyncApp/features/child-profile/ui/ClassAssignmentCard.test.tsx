import React from "react";
import { Linking } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useAppStore } from "@/store/useAppStore";
import { mapsUrl } from "@/lib/maps";
import { ClassAssignmentCard } from "./ClassAssignmentCard";
import type { ChildDetail } from "../types";

const lesson = (location: string, location_address: string | null) => ({
  coach_name: "Ann", day: "monday", time: "10:00", location, location_address, location_notes: null,
});

function show(classes: ChildDetail["classes"]) {
  render(<ClassAssignmentCard child={{ is_active: true, assignment_status: "assigned", classes } as unknown as ChildDetail} />);
}

afterEach(() => jest.restoreAllMocks());

it("each class with an address opens its own address in Maps; one without has no link", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  show([lesson("Pool A", "1 Pool Rd"), lesson("Pool B", null), lesson("Pool C", "3 Lane St")]);
  expect(screen.getAllByRole("link")).toHaveLength(2);
  await act(async () => {
    fireEvent.press(screen.getByRole("link", { name: "Open Pool C in Maps" }));
  });
  expect(open.mock.calls).toEqual([[mapsUrl("3 Lane St")]]);
});

it("says so when Maps cannot be opened", async () => {
  jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no handler"));
  const toast = jest.spyOn(useAppStore.getState(), "showToast");
  useAppStore.setState({ showToast: toast as never });
  show([lesson("Pool A", "1 Pool Rd")]);
  await act(async () => {
    fireEvent.press(screen.getByRole("link", { name: "Open Pool A in Maps" }));
  });
  expect(toast).toHaveBeenCalledWith(expect.stringContaining("Could not open Maps"), "error");
});
