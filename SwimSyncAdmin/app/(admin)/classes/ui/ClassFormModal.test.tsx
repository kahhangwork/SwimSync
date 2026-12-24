import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ClassRow } from "../types";
import { ClassFormModal } from "./ClassFormModal";

type Props = Parameters<typeof ClassFormModal>[0];

const cls = { id: "c1", title: "Tadpoles", coach_id: "k1", coach_name: "Ann", price_per_lesson: 30, start_time: "09:00:00", end_time: "10:00:00" } as ClassRow;
const coaches = [{ id: "k1", full_name: "Ann" }, { id: "k2", full_name: "Ben" }] as Props["coaches"];

function change<T>(over: object = {}) {
  return {
    isOpen: false, loading: false, was: null, next: null, from: "2026-12-05", setFrom: vi.fn(), saving: false,
    error: null, saved: null, typed: "", setTyped: vi.fn(), today: null, coming: null, unchecked: false, open: vi.fn(), close: vi.fn(), submit: vi.fn(), ...over,
  } as unknown as T;
}

function show(form: Partial<Props["form"]>, props: Partial<Props> = {}) {
  const all: Props = {
    coaches, price: change(), coach: change(), length: change(), changesLength: true, seesPrice: true,
    form: {
      showModal: true, setShowModal: vi.fn(), editing: null, title: "", coachId: "", day: "", startTime: "", endTime: "",
      locationId: "", rate: "", setsPrice: true, dayLock: "open", categories: [], categoryId: "", capacity: "", colour: null,
      pickerOptions: [], saving: false, saveError: null, ...form,
    } as Props["form"],
    ...props,
  };
  render(<ClassFormModal {...all} />);
  return all;
}
const button = (name: string) => screen.queryByRole<HTMLButtonElement>("button", { name });

it("a new class asks for its price and coach in the one form", () => {
  show({});
  expect(screen.getByText("Price per lesson (S$)")).toBeTruthy();
  expect(button("Change price")).toBeNull();
  expect(button("Change coach")).toBeNull();
});

it("a role that cannot set prices is told a new class starts at S$0", () => {
  show({ setsPrice: false }, { price: null });
  expect(screen.queryByText("Price per lesson (S$)")).toBeNull();
  expect(screen.getByText(/starts at S\$0 a lesson.*Invoices can't be generated/)).toBeTruthy();
});

it("an existing class shows its price, coach and length, each with its own Change", () => {
  const { price, coach, length } = show({ editing: cls });
  expect(within(screen.getByRole("region", { name: "Length" })).getByText("60 minutes")).toBeTruthy();
  fireEvent.click(button("Change length")!);
  expect(length!.open).toHaveBeenCalledWith("c1");
  expect(within(screen.getByRole("region", { name: "Price" })).getByText("S$30.00 a lesson")).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "Coach" })).getByText("Ann")).toBeTruthy();
  fireEvent.click(button("Change price")!);
  expect(price!.open).toHaveBeenCalledWith("c1");
  expect(coach!.open).not.toHaveBeenCalled();
});

it("a role that only sees prices gets no Change price, and one that cannot see them gets no price row", () => {
  show({ editing: cls }, { price: null });
  expect(screen.getByText("S$30.00 a lesson")).toBeTruthy();
  expect(button("Change price")).toBeNull();
  document.body.innerHTML = "";
  show({ editing: { ...cls, price_per_lesson: null } }, { price: null, seesPrice: false });
  expect(screen.queryByRole("region", { name: "Price" })).toBeNull();
  expect(screen.queryByText(/S\$/)).toBeNull();
  expect(button("Change coach")).toBeTruthy();
});

it("a role that cannot edit classes sees the coach but cannot change it", () => {
  show({ editing: cls }, { coach: null, changesLength: false });
  expect(screen.getByText("Ann")).toBeTruthy();
  expect(button("Change coach")).toBeNull();
  expect(button("Change length")).toBeNull();
  expect(button("Change price")).toBeTruthy();
});

it("the row shows a price just saved, not the one the form opened with", () => {
  show({ editing: cls }, { price: change({ today: { from: "2026-12-05", value: 35 }, saved: { value: 35, from: "2026-12-05", until: null } }) });
  expect(screen.getByText("S$35.00 a lesson")).toBeTruthy();
  expect(screen.queryByText(/S\$30/)).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("Saved: S$35.00 from 5 Dec 2026.");
});

it.each([["", true], ["0", true], ["30", true], ["35", false]])("Save price with %j typed is blocked: %s", (typed, blocked) => {
  const { price } = show({ editing: cls }, {
    price: change({ isOpen: true, typed, was: { from: "2000-01-01", value: 30 }, next: { from: "2026-12-20", value: 40 } }),
  });
  expect(screen.getByText(/On 5 Dec 2026 it is S\$30\.00\. Your change covers lessons from that day until 20 Dec 2026, when it becomes S\$40\.00/)).toBeTruthy();
  expect(button("Save price")!.disabled).toBe(blocked);
  fireEvent.click(button("Save price")!);
  expect(vi.mocked(price!.submit).mock.calls).toEqual(blocked ? [] : [[35]]);
});

it("price and coach cannot be opened while the class details are saving", () => {
  for (const saving of [true, false]) {
    document.body.innerHTML = "";
    show({ editing: cls, saving });
    expect(button("Change price")!.closest("fieldset")!.disabled).toBe(saving);
    expect(button("Change coach")!.closest("fieldset")!.disabled).toBe(saving);
  }
});

it("the end time of an existing class is shown, not typed", () => {
  show({ editing: cls, startTime: "09:15", endTime: "10:15" });
  expect(screen.getByText("End Time").nextElementSibling!.textContent).toMatch(/^10:15/);
  document.body.innerHTML = "";
  show({});
  expect(screen.getByText("End Time").nextElementSibling!.tagName).toBe("INPUT");
});

it.each([["", true], ["60", true], ["45.5", true], ["45", false]])("Save length with %j typed is blocked: %s", (typed, blocked) => {
  const { length } = show({ editing: cls }, { length: change({ isOpen: true, typed, was: { from: "2000-01-01", value: 60 } }) });
  expect(screen.getByText(/On 5 Dec 2026 it is 60 minutes\./)).toBeTruthy();
  expect(!!screen.queryByText("Enter whole minutes, such as 45.")).toBe(typed === "45.5");
  fireEvent.click(button("Save length")!);
  expect(vi.mocked(length!.submit).mock.calls).toEqual(blocked ? [] : [[45]]);
});

it.each(["price", "length"] as const)("the class details cannot be saved over an unfinished %s change", (which) => {
  show({ editing: cls }, { [which]: change({ isOpen: true }) });
  expect(button("Save Changes")!.disabled).toBe(true);
  expect(screen.getByText("Save or cancel the price, coach or length change below first.")).toBeTruthy();
});

it("a saved coach change says to calculate coach pay again", () => {
  show({ editing: cls }, { coach: change({ saved: { value: "k2", from: "2026-12-05", until: "2026-12-09" } }) });
  expect(screen.getByRole("status").textContent).toBe(
    "Saved: Ben from 5 Dec 2026 to 9 Dec 2026. If coach pay was already calculated for these lessons, calculate it again.",
  );
});

it.each([["", true], ["k1", true], ["k2", false]])("Save coach with %j chosen is blocked: %s", (typed, blocked) => {
  const { coach } = show({ editing: cls }, { coach: change({ isOpen: true, typed, was: { from: "2000-01-01", value: "k1" } }) });
  expect(button("Save coach")!.disabled).toBe(blocked);
  fireEvent.click(button("Save coach")!);
  expect(vi.mocked(coach!.submit).mock.calls).toEqual(blocked ? [] : [["k2"]]);
});

it.each([
  ["a price", {}, { price: change<Props["price"]>({ isOpen: true, saving: true }) }],
  ["the class", { saving: true }, {}],
])("the form cannot be closed while %s is saving", (_, form, props) => {
  const busy = show({ editing: cls, ...form }, props);
  fireEvent.click(button("Dismiss")!);
  expect(busy.form.setShowModal).not.toHaveBeenCalled();
  document.body.innerHTML = "";
  const idle = show({ editing: cls });
  fireEvent.click(button("Dismiss")!);
  expect(idle.form.setShowModal).toHaveBeenCalledWith(false);
});

it.each([["30.555", true], ["", false], ["35", false]])("typing %j as the new price explains itself: %s", (typed, says) => {
  show({ editing: cls }, { price: change({ isOpen: true, typed, was: { from: "2000-01-01", value: 30 } }) });
  const box = screen.getByLabelText("New price (S$)");
  expect(!!screen.queryByText(/^Enter a price above S\$0/)).toBe(says);
  expect(box.getAttribute("aria-invalid")).toBe(String(says));
  if (says) expect(document.getElementById(box.getAttribute("aria-describedby")!)!.textContent).toMatch(/such as 30\.50/);
});

const twins = [{ id: "k1", full_name: "Ben", email: "b1@x.test" }, { id: "k2", full_name: "Ben", email: "b2@x.test" }] as Props["coaches"];
const choices = () => screen.getAllByRole<HTMLOptionElement>("option").filter((o) => /^k/.test(o.value)).map((o) => o.textContent);

it("tells two coaches with one name apart, on a new class and on a coach change", () => {
  show({}, { coaches: twins });
  expect(choices()).toEqual(["Ben · b1@x.test", "Ben · b2@x.test"]);
  document.body.innerHTML = "";
  show({ editing: cls }, { coaches: twins, coach: change({ isOpen: true, was: { from: "2000-01-01", value: "k1" } }) });
  expect(choices()).toEqual(["Ben · b1@x.test", "Ben · b2@x.test"]);
  expect(screen.getByText(/it is Ben · b1@x\.test\./)).toBeTruthy();
});

it("shows the length in force today, and the coming one with its date", () => {
  show({ editing: { ...cls, end_time: "09:45:00" }, startTime: "09:00", endTime: "09:45" }, {
    length: change({ today: { from: "2000-01-01", value: 60 }, coming: { from: "2027-01-01", value: 45 } }),
  });
  const row = screen.getByRole("region", { name: "Length" });
  expect(row.textContent).toContain("60 minutes");
  expect(within(row).getByText("Changes to 45 minutes on 1 Jan 2027.")).toBeTruthy();
  expect(screen.getByText("End Time").nextElementSibling!.textContent).toMatch(/^10:00/);
});

it("says so when a coming change could not be checked", () => {
  show({ editing: cls }, { length: change({ unchecked: true }) });
  expect(screen.getByText(/Could not check for a coming change/)).toBeTruthy();
});

it("leaves out disabled coaches, on a new class and on a coach change", () => {
  const list = [...coaches, { id: "k3", full_name: "Cat", disabled: true }] as Props["coaches"];
  const names = (label: string) => [...screen.getByLabelText<HTMLSelectElement>(label).options].map((o) => o.text);
  show({}, { coaches: list });
  expect([...screen.getAllByRole<HTMLSelectElement>("combobox")[0].options].map((o) => o.text)).toEqual(["— Choose a coach —", "Ann", "Ben"]);
  cleanup();
  show({ editing: { ...cls, coach_id: "k3", coach_name: "Cat" } }, { coaches: list, coach: change({ isOpen: true, was: { from: "2000-01-01", value: "k3" } }) });
  expect(names("New coach")).toEqual(["Choose a coach…", "Ann", "Ben"]);
  expect(screen.getAllByText(/Cat/).length).toBeGreaterThan(0);
});
