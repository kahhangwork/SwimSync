import React from "react";
import { render, screen, within } from "@testing-library/react-native";
import { MoneySummary } from "./MoneySummary";

type ReactTestInstance = ReturnType<typeof screen.getByText>;

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: (p: { name: string }) => <Text>{`icon:${p.name}`}</Text> };
});

function hostAncestor(el: ReactTestInstance, n: number): ReactTestInstance {
  let node = el;
  while (n > 0) {
    node = node.parent!;
    if (typeof node.type === "string") n--;
  }
  return node;
}

function cardOf(title: string) {
  return hostAncestor(screen.getByText(title), 2);
}

describe("MoneySummary", () => {
  it("outstanding card shows exactly its amount and says it is family-wide", () => {
    render(<MoneySummary totalOutstanding={120} creditBalance={35.5} />);
    const card = within(cardOf("Outstanding Payment"));
    expect(card.getByText("S$120.00")).toBeTruthy();
    expect(card.queryByText("S$35.50")).toBeNull();
    expect(card.getByText("Across all children — tap an invoice to pay")).toBeTruthy();
  });

  it("credit card shows exactly its amount", () => {
    render(<MoneySummary totalOutstanding={120} creditBalance={35.5} />);
    const card = within(cardOf("Credit Balance"));
    expect(card.getByText("S$35.50")).toBeTruthy();
    expect(card.queryByText("S$120.00")).toBeNull();
    expect(card.getByText("Will be applied to your next invoice automatically")).toBeTruthy();
  });

  it("zero outstanding and zero credit render neither card", () => {
    render(<MoneySummary totalOutstanding={0} creditBalance={0} />);
    expect(screen.queryByText("Outstanding Payment")).toBeNull();
    expect(screen.queryByText("Credit Balance")).toBeNull();
  });

  it("outstanding only: the credit card is absent", () => {
    render(<MoneySummary totalOutstanding={120} creditBalance={0} />);
    expect(screen.getByText("Outstanding Payment")).toBeTruthy();
    expect(screen.getByText("S$120.00")).toBeTruthy();
    expect(screen.queryByText("Credit Balance")).toBeNull();
  });

  it("credit only: the outstanding card is absent", () => {
    render(<MoneySummary totalOutstanding={0} creditBalance={35.5} />);
    expect(screen.getByText("Credit Balance")).toBeTruthy();
    expect(screen.getByText("S$35.50")).toBeTruthy();
    expect(screen.queryByText("Outstanding Payment")).toBeNull();
  });
});
