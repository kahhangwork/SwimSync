import React, { useState } from "react";
import { TouchableOpacity } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { CandidatesOverlay } from "./CandidatesOverlay";
import type { ClaimCandidate } from "@/lib/claimCandidates";

const ONE: ClaimCandidate[] = [
  { student_id: "stu-1", masked_name: "A*** T**", match_reason: "email", last_lesson: null, class_title: null },
];

function Harness({ submit, initial = null }: { submit: jest.Mock; initial?: string | null }) {
  const [chosen, setChosen] = useState<string | null>(initial);
  return (
    <CandidatesOverlay
      candidates={ONE}
      chosen={chosen}
      setChosen={setChosen}
      loading={false}
      submit={submit}
      name="Anna"
      setCandidates={jest.fn()}
    />
  );
}

function answerButton(label: RegExp) {
  return screen.UNSAFE_getAllByType(TouchableOpacity).find((t) => label.test(textOf(t)))!;
}

function textOf(node: ReturnType<typeof screen.UNSAFE_getByType>): string {
  return node.children.map((c: string | typeof node) => (typeof c === "string" ? c : textOf(c))).join("");
}

describe("CandidatesOverlay", () => {
  it("one candidate: none selected, and Yes does nothing until it is tapped", () => {
    const submit = jest.fn();
    render(<Harness submit={submit} />);
    const card = screen.getByRole("button", { name: /A\*\*\* T\*\*/ });
    expect(card.props.accessibilityState).toEqual({ selected: false });
    fireEvent.press(screen.getByText("Yes, that’s my child"));
    fireEvent.press(screen.getByText("I’m not sure"));
    expect(submit).not.toHaveBeenCalled();

    fireEvent.press(screen.getByText(/A\*\*\* T\*\*/));
    expect(screen.getByRole("button", { name: /A\*\*\* T\*\*/ }).props.accessibilityState).toEqual({ selected: true });
    fireEvent.press(screen.getByText("Yes, that’s my child"));
    expect(submit).toHaveBeenCalledWith("claim_confirmed", "stu-1");
  });

  it("the three answers share one className once a child is chosen", () => {
    render(<Harness submit={jest.fn()} initial="stu-1" />);
    const classes = [/^Yes, that/, /^I.m not sure/, /^No, add Anna as a new child/].map(
      (l) => String(answerButton(l).props.className).split(/\s+/).filter(Boolean).sort().join(" ")
    );
    expect(classes[0]).toBeTruthy();
    expect(new Set(classes).size).toBe(1);
  });
});
