import React from "react";
import { Platform } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

const mockPicker: { loads: number; opens: number; props: Record<string, any> | null } = { loads: 0, opens: 0, props: null };
jest.mock("@react-native-community/datetimepicker", () => {
  mockPicker.loads++;
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => {
      mockPicker.props = props;
      return null;
    },
    DateTimePickerAndroid: {
      open: (props: Record<string, unknown>) => {
        mockPicker.opens++;
        mockPicker.props = props;
      },
    },
  };
});
jest.mock("@/lib/lessonDates", () => ({ ...jest.requireActual("@/lib/lessonDates"), todayInSg: () => "2026-12-24" }));

import { DateField } from "./DateField";

const onChange = jest.fn();
const field = () => screen.getByRole("button", { name: "Date of Birth" });
const open = (value: string) => {
  render(<DateField value={value} onChange={onChange} accessibilityLabel="Date of Birth" />);
  fireEvent.press(field());
};
const spin = (date: Date) => act(() => { mockPicker.props!.onValueChange({}, date); });

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockPicker, { opens: 0, props: null });
});
afterEach(() => jest.restoreAllMocks());

it("the web never loads the phone's picker", () => {
  jest.replaceProperty(Platform, "OS", "web");
  const before = mockPicker.loads;
  jest.isolateModules(() => {
    const { DateField: Fresh } = require("./DateField");
    Fresh({ value: "2019-03-14", onChange, accessibilityLabel: "Date of Birth" });
  });
  expect(mockPicker.loads).toBe(before);
});

describe.each(["ios", "android"] as const)("on %s", (os) => {
  beforeEach(() => jest.replaceProperty(Platform, "OS", os));

  it("shows the date in words, and opens on it with no future dates", () => {
    open("2019-03-14");
    expect(screen.getByText("14 Mar 2019")).toBeTruthy();
    expect(mockPicker.props!.value).toEqual(new Date(2019, 2, 14, 12));
    expect(mockPicker.props!.maximumDate).toEqual(new Date(2026, 11, 24, 12));
  });

  it("a saved date in the future opens on today, so it can't be confirmed again", () => {
    open("2027-03-14");
    expect(mockPicker.props!.value).toEqual(new Date(2026, 11, 24, 12));
  });

  it.each(["", "garbage"])("%p asks for a date, and opens without crashing", (value) => {
    open(value);
    expect(screen.getByText("Choose a date")).toBeTruthy();
    expect(mockPicker.props!.value).toEqual(new Date(2020, 0, 1, 12));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("on an iPhone the wheel only moves; the button chooses", () => {
  beforeEach(() => jest.replaceProperty(Platform, "OS", "ios"));

  it("the button names the date it will save", () => {
    open("2019-03-14");
    spin(new Date(2018, 6, 9, 12));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText("Use 9 Jul 2018"));
    expect(onChange.mock.calls).toEqual([["2018-07-09"]]);
    expect(screen.queryByText("Cancel")).toBeNull();
  });

  it("Cancel changes nothing, and the next opening starts from the saved date", () => {
    open("2019-03-14");
    spin(new Date(2018, 6, 9, 12));
    fireEvent.press(screen.getByText("Cancel"));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.press(field());
    expect(screen.getByText("Use 14 Mar 2019")).toBeTruthy();
  });
});

describe("on Android the phone's own dialog asks", () => {
  beforeEach(() => jest.replaceProperty(Platform, "OS", "android"));

  it("OK saves the day; drawing the form again never reopens or resets the dialog", () => {
    open("2019-03-14");
    screen.rerender(<DateField value="2019-03-14" onChange={onChange} accessibilityLabel="Date of Birth" />);
    expect(mockPicker.opens).toBe(1);
    spin(new Date(2018, 6, 9, 12));
    expect(onChange.mock.calls).toEqual([["2018-07-09"]]);
  });

  it("a dialog that can't open says so, and the field can be pressed again", () => {
    open("2019-03-14");
    act(() => { mockPicker.props!.onError(new Error("no activity")); });
    expect(screen.getByText(/could not be opened/)).toBeTruthy();
    fireEvent.press(field());
    expect(mockPicker.opens).toBe(2);
    expect(screen.queryByText(/could not be opened/)).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});
