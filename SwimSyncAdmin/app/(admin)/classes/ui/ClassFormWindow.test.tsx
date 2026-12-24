import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ClassRow } from "../types";

const { price, coach, length } = vi.hoisted(() => {
  const source = () => ({ read: vi.fn(), save: vi.fn() });
  return { price: source(), coach: source(), length: source() };
});
vi.mock("../domain/termSources", () => ({ PRICE: price, COACH: coach, LENGTH: length }));

import { ClassFormWindow } from "./ClassFormWindow";

type Props = Parameters<typeof ClassFormWindow>[0];

const row = (id: string) => ({ id, title: id, coach_id: "k1", coach_name: "Ann", price_per_lesson: 30, start_time: "09:00:00", end_time: "10:00:00" }) as ClassRow;

const setMinutes = vi.fn();
function window(editing: ClassRow | null, access: Props["access"] = { pricing: "edit", operations: "edit" }, showModal = editing !== null) {
  const form = {
    showModal, setShowModal: vi.fn(), editing, title: "", coachId: "", day: "", startTime: "", endTime: "",
    locationId: "", rate: "", setsPrice: true, dayLock: "open", categories: [], categoryId: "", capacity: "", colour: null,
    pickerOptions: [], saving: false, saveError: null, setMinutes,
  } as unknown as Props["form"];
  return <ClassFormWindow form={form} coaches={[{ id: "k1", full_name: "Ann" }] as Props["coaches"]} access={access} onSaved={vi.fn()} />;
}
const button = (name: string) => screen.queryByRole<HTMLButtonElement>("button", { name });

beforeEach(() => {
  vi.resetAllMocks();
  price.read.mockResolvedValue({ data: [{ from: "2000-01-01", value: 30 }], error: null });
  price.save.mockResolvedValue({ data: null, error: null });
});

it.each([["closed in between", true], ["swapped directly", false]])(
  "a price change left open on one class never reaches the next: %s", async (_, closes) => {
    const { rerender } = render(window(row("c1")));
    await act(async () => { fireEvent.click(button("Change price")!); });
    fireEvent.change(screen.getByLabelText("New price (S$)"), { target: { value: "55" } });
    if (closes) rerender(window(null));
    rerender(window(row("c2")));
    expect(screen.queryByLabelText("New price (S$)")).toBeNull();
    await act(async () => { fireEvent.click(button("Change price")!); });
    fireEvent.change(screen.getByLabelText("New price (S$)"), { target: { value: "35" } });
    await act(async () => { fireEvent.click(button("Save price")!); });
    expect(price.save.mock.calls.map((c) => c.slice(0, 2))).toEqual([["c2", 35]]);
  });

it("a class opened again starts with its boxes closed", async () => {
  const { rerender } = render(window(row("c1")));
  await act(async () => { fireEvent.click(button("Change price")!); });
  rerender(window(row("c1"), undefined, false));
  rerender(window(row("c1")));
  expect(button("Change price")).toBeTruthy();
  expect(button("Save price")).toBeNull();
});

it.each([
  ["edit", "edit", true, true, true],
  ["view", "edit", true, false, true],
  ["none", "edit", false, false, true],
  ["edit", "view", true, true, false],
] as const)("Pricing %s and Operations %s", (pricing, operations, seesPrice, changesPrice, changesCoach) => {
  render(window(row("c1"), { pricing, operations }));
  expect(!!screen.queryByRole("region", { name: "Price" })).toBe(seesPrice);
  expect(!!button("Change price")).toBe(changesPrice);
  expect(!!button("Change coach")).toBe(changesCoach);
  expect(!!button("Change length")).toBe(changesCoach);
});

it.each([[null, [[45]]], ["2026-12-19", []]])("a saved length that lasts until %s reaches the form's times: %j", async (until, told) => {
  length.read.mockResolvedValue({ data: [{ from: "2000-01-01", value: 60 }], error: null });
  length.save.mockResolvedValue({ data: until, error: null });
  render(window(row("c1")));
  await act(async () => { fireEvent.click(button("Change length")!); });
  fireEvent.change(screen.getByLabelText("New length (minutes)"), { target: { value: "45" } });
  await act(async () => { fireEvent.click(button("Save length")!); });
  expect(length.save.mock.calls[0].slice(0, 2)).toEqual(["c1", 45]);
  expect(setMinutes.mock.calls).toEqual(told);
});
