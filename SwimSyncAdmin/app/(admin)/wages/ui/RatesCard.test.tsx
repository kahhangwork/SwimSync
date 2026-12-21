import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { CoachRow } from "../types";
import { RatesCard } from "./RatesCard";

const rate = (amount: number) => ({ amount, unit_minutes: 45, effective_from: "2000-01-01" });
const coaches: CoachRow[] = Array.from({ length: 51 }, (_, n) => ({
  id: "id-" + n, name: "Coach " + n, rate: n === 1 ? null : rate(n + 1),
  shadowRate: n === 50 ? rate(100) : n === 0 ? rate(9) : null,
}));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const first = () => within(screen.getAllByRole("row")[1]);
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search rates"), { target: { value } });

function setup(rows = coaches, busy = false) {
  const save = vi.fn();
  function Editor() {
    const [rateFor, setRateFor] = useState<string | null>(busy ? rows[0].id : null);
    const [rateAmount, setRateAmount] = useState("");
    const [rateRole, setRateRole] = useState<"main" | "shadow">("main");
    const [rateUnit, setRateUnit] = useState("");
    const [rateFrom, setRateFrom] = useState("");
    return <RatesCard coaches={rows} rateFor={rateFor} setRateFor={setRateFor}
      rateRole={rateRole} setRateRole={setRateRole} rateAmount={rateAmount} setRateAmount={setRateAmount}
      rateUnit={rateUnit} setRateUnit={setRateUnit} rateFrom={rateFrom} setRateFrom={setRateFrom}
      busy={busy} handleSaveRate={id => save(id, rateRole, rateAmount, rateUnit)} />;
  }
  render(<Editor />);
  return save;
}

it("sorts all shadow rates numerically before paging, blanks last, and searches formatted terms", () => {
  setup();
  expect(screen.queryByText("Coach 50")).toBeNull();
  click("Shadow rate");
  expect(first().getByText("Coach 50")).toBeTruthy();
  click("Shadow rate");
  expect(first().getByText("Coach 0")).toBeTruthy();
  search("S$100.00 per 45 min");
  expect(screen.getByText("Coach 50")).toBeTruthy();
  search("not on payroll");
  expect(screen.getByText("Coach 1")).toBeTruthy();
  search("From the start");
  expect(screen.queryByText("Coach 1")).toBeNull();
  expect(screen.getAllByRole("row")).toHaveLength(51);
});

it("retains a hidden shadow rate draft on its original ID and blocks accidental replacement", () => {
  const save = setup();
  fireEvent.click(first().getByRole("button", { name: "Change rate" }));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "shadow" } });
  fireEvent.change(screen.getByPlaceholderText("30.00"), { target: { value: "33" } });
  click("Next");
  expect(screen.queryByPlaceholderText("30.00")).toBeNull();
  expect(screen.getByRole("button", { name: "Change rate" })).toHaveProperty("disabled", true);
  expect(screen.getByText(/editing.*Coach 0/i)).toBeTruthy();
  click("Previous");
  expect(screen.getByPlaceholderText("30.00")).toHaveProperty("value", "33");
  search("Coach 50");
  expect(screen.getByRole("button", { name: "Change rate" })).toHaveProperty("disabled", true);
  click("Clear all");
  click("Save");
  expect(save.mock.calls).toEqual([["id-0", "shadow", "33", "45"]]);
});

it("distinguishes namesakes and offers all four column filters", async () => {
  setup([coaches[0], { ...coaches[1], name: "Coach 0" }]);
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent))
    .toEqual(["Coach", "Current rate", "In effect from", "Shadow rate"]);
  fireEvent.click(await screen.findByRole("checkbox", { name: /Coach 0.*id-1/ }));
  click("Apply");
  expect(screen.getByText("Not on payroll")).toBeTruthy();
  expect(screen.getAllByRole("row")).toHaveLength(2);
});

it("prevents typing over a pending save", () => {
  setup([coaches[0]], true);
  expect(screen.getByPlaceholderText("30.00").matches(":disabled")).toBe(true);
  expect(screen.getByRole("combobox").matches(":disabled")).toBe(true);
  expect(screen.getByRole("button", { name: "Cancel" }).matches(":disabled")).toBe(true);
});
