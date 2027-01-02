import React from "react";
import { render, screen } from "@testing-library/react-native";

jest.mock("expo-router", () => {
  const { Text } = require("react-native");
  return { Link: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text> };
});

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
