import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("expo-router", () => {
  const { Text } = require("react-native");
  return { Link: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text> };
});

import { LinkNotOpened } from "@/components/LinkNotOpened";
import { NotFoundView as InvoiceNotFound } from "@/features/public-invoice/ui/NotFoundView";
import { NotFoundView as PackageNotFound } from "@/features/public-package/ui/NotFoundView";

it.each([
  ["invoice", InvoiceNotFound],
  ["package", PackageNotFound],
])("an old %s link says to ask the school for a new one and not to pay twice", (_name, View) => {
  render(<View />);
  expect(
    screen.getByText(
      "This payment link no longer works. Please ask your swim school for a new one. If you've already paid, don't pay again.",
    ),
  ).toBeTruthy();
});

it("a page that couldn't load says the link may be fine, and offers another try", () => {
  const retry = jest.fn();
  render(<LinkNotOpened retry={retry} />);
  expect(screen.getByText("Please check your connection and try again. You don't need a new link yet.")).toBeTruthy();
  expect(screen.queryByText(/no longer works/)).toBeNull();
  expect(screen.getByText("Sign in to SwimChapter")).toBeTruthy();
  fireEvent.press(screen.getByText("Try again"));
  expect(retry).toHaveBeenCalledTimes(1);
});
