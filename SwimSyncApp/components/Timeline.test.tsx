import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import type { TimelineEntry, UpdateStatus } from "@/lib/progressTimeline";
import { Timeline } from "./Timeline";

const update = (status: UpdateStatus | null, canChange = false): TimelineEntry => ({
  key: `u-${status}`, look: "update", when: "26 Oct, Coach Lee", changes: [],
  update: { id: "u1", version: 1, status, mine: canChange, canChange, words: "Good kick." },
});

it.each([
  ["waiting", "With the school"],
  ["shared", "Shared"],
  ["not_shared", "Not shared"],
  ["taken_back", "Not shared"],
] as const)("a coach reads %s as %s", (status, label) => {
  render(<Timeline entries={[update(status)]} />);
  expect(screen.getByText(label)).toBeTruthy();
});

it("a parent, who gets no status, sees no tag", () => {
  render(<Timeline entries={[update(null)]} />);
  expect(screen.getByText("Good kick.")).toBeTruthy();
  expect(screen.queryByText(/shared|school/i)).toBeNull();
});

it("Change shows only on an update that can still change", () => {
  const onChange = jest.fn();
  const mine = update("waiting", true);
  render(<Timeline entries={[mine, { ...update("shared"), key: "other" }]} onChange={onChange} />);
  fireEvent.press(screen.getByRole("button", { name: "Change" }));
  expect(onChange).toHaveBeenCalledWith(mine);
});

it("one assessment day shows its date once and every skill", () => {
  const changes = [{ title: "Glide", detail: "Developing to Mastered" }, { title: "Kick", detail: null }];
  render(<Timeline entries={[{ key: "g", look: "grade", when: "26 Oct, Assessment", changes, update: null }]} />);
  expect(screen.getAllByText("26 Oct, Assessment")).toHaveLength(1);
  expect(["Glide", "Developing to Mastered", "Kick"].every((t) => screen.getByText(t))).toBe(true);
});

it("no Change without someone to handle it", () => {
  render(<Timeline entries={[update("waiting", true)]} />);
  expect(screen.queryByText("Change")).toBeNull();
});
