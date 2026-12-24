import React from "react";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";

const mockDao = { fetchChildren: jest.fn(), fetchDueCount: jest.fn() };
jest.mock("./dao/progress.rpc", () => ({
  fetchChildren: () => mockDao.fetchChildren(),
  fetchDueCount: () => mockDao.fetchDueCount(),
}));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));
let mockFocus: () => void = () => {};
const mockPush = jest.fn();
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { push: (...a: unknown[]) => mockPush(...a) },
    useFocusEffect: (cb: () => void) => {
      mockFocus = cb;
      useEffect(() => {
        cb();
      }, [cb]);
    },
  };
});

import StudentsScreen from "@/app/(coach)/students/index";
import { useAppStore } from "@/store/useAppStore";
import { useChildren } from "./domain/useChildren";

const kid = (id: string, full_name: string, days_late: number | null, last: string | null = null) => ({
  student_id: id,
  full_name,
  date_of_birth: null,
  level_label: null,
  classes: [{ id: "c1", title: "Dolphins", day_of_week: "monday", start_time: "16:00:00" }],
  last_update_on: last,
  due_on: days_late === null ? null : "2026-12-01",
  days_late,
  can_write: true,
  needs_review: true,
});
const answer = (data: unknown) => ({ data, error: null });
const DOWN = { data: null, error: { message: "down" } };

beforeEach(() => {
  mockPush.mockClear();
  mockDao.fetchChildren.mockReset().mockResolvedValue(answer([kid("ava", "Ava Sample", 28), kid("emma", "Emma Sample", 0), kid("noah", "Noah Sample", -2)]));
  mockDao.fetchDueCount.mockReset().mockResolvedValue(answer(2));
  useAppStore.setState({ session: { id: "p1", email: "", role: "coach", fullName: "" }, updatesDue: 0 });
});

async function open() {
  render(<StudentsScreen />);
  await act(async () => {});
}

it("due children come first with how late they are, then everyone else, each part with its count", async () => {
  await open();
  const text = screen.getAllByText(/./).map((t) => [t.props.children].flat().join(""));
  const at = (words: string) => text.indexOf(words);
  expect(at("Update due")).toBeLessThan(at("2 children"));
  expect(at("Ava Sample")).toBeLessThan(at("Emma Sample"));
  expect(at("Emma Sample")).toBeLessThan(at("Everyone else"));
  expect(at("Everyone else")).toBeLessThan(at("Noah Sample"));
  expect([at("4 weeks late"), at("Due today"), at("1 child")].every((i) => i > 0)).toBe(true);
  expect(screen.getAllByText("No update yet")).toHaveLength(2);
});

it("with the setting off it is one list with no parts", async () => {
  mockDao.fetchChildren.mockResolvedValue(answer([kid("ava", "Ava Sample", null)]));
  await open();
  expect(screen.getByText("Ava Sample")).toBeTruthy();
  expect(screen.queryByText("Update due")).toBeNull();
  expect(screen.queryByText("Everyone else")).toBeNull();
});

it("a search covers both parts, says when no one matches, and a child opens", async () => {
  await open();
  const box = screen.getByLabelText("Find a child");
  fireEvent.changeText(box, "noah");
  expect(screen.queryByText("Update due")).toBeNull();
  fireEvent.press(screen.getByText("Noah Sample"));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/(coach)/students/[id]", params: { id: "noah" } });
  fireEvent.changeText(box, "zed");
  expect(screen.getByText('No one matches "zed"')).toBeTruthy();
});

it("a failed load is never an empty list, and Try again loads it", async () => {
  mockDao.fetchChildren.mockResolvedValueOnce(DOWN);
  await open();
  expect(screen.getByText("Your children could not be loaded")).toBeTruthy();
  expect(screen.queryByText("No children in your classes yet")).toBeNull();
  await act(async () => fireEvent.press(screen.getByText("Try again")));
  expect(screen.getByText("Ava Sample")).toBeTruthy();
});

it("a coach with no children is told so", async () => {
  mockDao.fetchChildren.mockResolvedValue(answer([]));
  await open();
  expect(screen.getByText("No children in your classes yet")).toBeTruthy();
});

it("the list and the tab's number are read again each time Students opens", async () => {
  await open();
  expect(useAppStore.getState().updatesDue).toBe(2);
  mockDao.fetchDueCount.mockResolvedValue(answer(1));
  mockDao.fetchChildren.mockResolvedValue(answer([kid("emma", "Emma Sample", 0)]));
  await act(async () => mockFocus());
  expect(useAppStore.getState().updatesDue).toBe(1);
  expect(screen.queryByText("Ava Sample")).toBeNull();
});

it("coming back after sending an update, that child is no longer late while the list is still loading", async () => {
  const childPage = renderHook(() => useChildren());
  await open();
  let release: (v: unknown) => void = () => {};
  mockDao.fetchChildren.mockReturnValue(new Promise((r) => (release = r)));
  await act(async () => {
    void childPage.result.current.restart("ava");
    mockFocus();
  });
  expect(screen.queryByText("4 weeks late")).toBeNull();
  expect(screen.getByText("Ava Sample")).toBeTruthy();
  expect(screen.getByText("Due today")).toBeTruthy();
  await act(async () => release(answer([kid("ava", "Ava Sample", 1), kid("emma", "Emma Sample", 0)])));
  expect(screen.getByText("1 day late")).toBeTruthy();
});

it("a list asked for before the update was sent never brings the old lateness back", async () => {
  const childPage = renderHook(() => useChildren());
  await open();
  let early: (v: unknown) => void = () => {};
  mockDao.fetchChildren.mockReturnValueOnce(new Promise((r) => (early = r))).mockReturnValue(new Promise(() => {}));
  await act(async () => mockFocus());
  await act(async () => {
    void childPage.result.current.restart("ava");
  });
  await act(async () => early(answer([kid("ava", "Ava Sample", 28), kid("emma", "Emma Sample", 0)])));
  expect(screen.queryByText("4 weeks late")).toBeNull();
  expect(screen.getByText("Due today")).toBeTruthy();
});
