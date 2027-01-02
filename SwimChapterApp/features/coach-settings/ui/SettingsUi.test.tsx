import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import { PayNowQrCard } from "./PayNowQrCard";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: (p: { name: string }) => <Text>{`icon:${p.name}`}</Text> };
});

const renderCard = (hasPaynowId: boolean) => render(<PayNowQrCard hasPaynowId={hasPaynowId} canEditBilling />);

function panelOf(text: RegExp): string {
  let node = screen.getByText(text).parent;
  while (node && !/\bborder\b/.test(node.props.className ?? "")) node = node.parent;
  return node?.props.className ?? "";
}

describe("coach Settings UI", () => {
  it("no PayNow ID → a Warning panel; set → Success", () => {
    renderCard(false);
    expect(panelOf(/^No PayNow ID set yet/)).toContain("bg-status-warning-bg");
    renderCard(true);
    expect(panelOf(/^Your PayNow ID is set/)).toContain("bg-status-success-bg");
  });

  it("with no PayNow ID, names the settings page that holds it", () => {
    renderCard(false);
    expect(screen.getByText(/admin panel \(Settings → Invoices and PayNow\)/)).toBeTruthy();
  });
});

it("explains the PayNow QR", () => {
  renderCard(true);
  expect(screen.getByText("Your PayNow ID is set.")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("About PayNow QR Code"));
  expect(screen.getByText(/amount and reference filled in/)).toBeTruthy();
});
