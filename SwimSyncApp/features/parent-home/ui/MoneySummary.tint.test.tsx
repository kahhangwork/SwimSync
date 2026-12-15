import React from "react";
import { render, screen } from "@testing-library/react-native";
import { MoneySummary } from "./MoneySummary";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: (p: { name: string; color?: string }) => <Text>{`icon:${p.name}:${p.color}`}</Text> };
});

type Node = ReturnType<typeof screen.getByText>;

function classesUnder(node: Node): string[] {
  const own = typeof node.props.className === "string" ? [node.props.className] : [];
  return own.concat(...node.children.map((c: string | typeof node) => (typeof c === "string" ? [] : classesUnder(c))));
}

function outstandingCard(): Node {
  let node: Node | null = screen.getByText("Outstanding Payment");
  while (node && !/\brounded-card\b/.test(String(node.props.className ?? ""))) node = node.parent;
  return node!;
}

describe("MoneySummary outstanding card tint", () => {
  it("an unpaid bill is a Warning container, never red", () => {
    render(<MoneySummary totalOutstanding={120} creditBalance={0} />);
    const card = outstandingCard();
    expect(String(card.props.className)).toMatch(/\bbg-status-warning-bg\b/);
    expect(String(card.props.className)).toMatch(/\bborder-status-warning-border\b/);
    expect(screen.getByText("Outstanding Payment").props.className).toMatch(/\btext-status-warning-text\b/);
    for (const cls of classesUnder(card)) expect(cls).not.toMatch(/danger|\bred\b|-red-/);
    expect(screen.queryByText(/#b91c1c|#dc2626|#ef4444/i)).toBeNull();
  });
});
