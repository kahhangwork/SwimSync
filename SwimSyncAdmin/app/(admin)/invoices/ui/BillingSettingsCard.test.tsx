import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { ComponentProps } from "react";
import { BillingSettingsCard } from "./BillingSettingsCard";


type Props = ComponentProps<typeof BillingSettingsCard>;

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    autoEnabled: true,
    togglingAuto: false,
    onToggleAuto: vi.fn(),
    runDay: 5,
    setRunDay: vi.fn(),
    savingRunDay: false,
    runDayMessage: null,
    onSaveRunDay: vi.fn(),
    paymentDays: 14,
    setPaymentDays: vi.fn(),
    savingPaymentDays: false,
    paymentDaysMessage: null,
    onSavePaymentDays: vi.fn(),
    paynowUen: "",
    setPaynowUen: vi.fn(),
    paynowMobile: "",
    setPaynowMobile: vi.fn(),
    onSavePaynow: vi.fn(),
    paynowSaved: null,
    ...over,
  };
  const utils = render(<BillingSettingsCard {...props} />);
  return { props, ...utils };
}

const toggle = () =>
  screen.getByRole("button", { name: "Automatic monthly invoice generation" });
const runDay = () => screen.getByLabelText("Generate automatic invoices from day") as HTMLInputElement;
const uen = () => screen.getByLabelText("UEN") as HTMLInputElement;
const mobile = () => screen.getByLabelText("or mobile") as HTMLInputElement;

describe("BillingSettingsCard — automatic generation + run day", () => {
  it("the auto toggle reflects the setting and calls the handler", () => {
    const on = setup({ autoEnabled: true });
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Runs from day 5 for the previous month")).toBeTruthy();
    fireEvent.click(toggle());
    expect(on.props.onToggleAuto).toHaveBeenCalledTimes(1);
    on.unmount();

    setup({ autoEnabled: false });
    expect(toggle().getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText(/no effect while automatic generation is off/)).toBeTruthy();
  });

  it("unknown settings (no business selected) are shown as unknown and locked", () => {
    const { props } = setup({ autoEnabled: null, runDay: null, paynowUen: null, paynowMobile: null });
    expect(screen.getByText("No business selected")).toBeTruthy();
    expect(screen.queryByText(/Runs from day/)).toBeNull();
    expect((toggle() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(toggle());
    expect(props.onToggleAuto).not.toHaveBeenCalled();
    expect(runDay().value).toBe("");
    expect(runDay().disabled).toBe(true);
    expect(uen().disabled).toBe(true);
    expect(mobile().disabled).toBe(true);
  });

  it("the run day saves on blur with the typed number, not per keystroke", () => {
    const { props } = setup({ runDay: 5 });
    expect(runDay().value).toBe("5");
    fireEvent.change(runDay(), { target: { value: "12" } });
    expect(props.setRunDay).toHaveBeenCalledWith(12);
    expect(props.onSaveRunDay).not.toHaveBeenCalled();
    fireEvent.blur(runDay(), { target: { value: "12" } });
    expect(props.onSaveRunDay).toHaveBeenCalledTimes(1);
    expect(props.onSaveRunDay).toHaveBeenCalledWith(12);
  });

  it("the run day is locked while it saves", () => {
    setup({ savingRunDay: true });
    expect(runDay().disabled).toBe(true);
  });
});

describe("BillingSettingsCard — PayNow", () => {
  it("each PayNow field saves under its own column, on blur", () => {
    const { props } = setup({ paynowUen: "201403121W", paynowMobile: "91234567" });
    expect(uen().value).toBe("201403121W");
    expect(mobile().value).toBe("91234567");

    fireEvent.change(uen(), { target: { value: "T12LL3456A" } });
    expect(props.setPaynowUen).toHaveBeenCalledWith("T12LL3456A");
    fireEvent.blur(uen(), { target: { value: "T12LL3456A" } });
    expect(props.onSavePaynow).toHaveBeenLastCalledWith("paynow_uen", "T12LL3456A");

    fireEvent.change(mobile(), { target: { value: "98765432" } });
    expect(props.setPaynowMobile).toHaveBeenCalledWith("98765432");
    fireEvent.blur(mobile(), { target: { value: "98765432" } });
    expect(props.onSavePaynow).toHaveBeenLastCalledWith("paynow_mobile", "98765432");
    expect(props.onSavePaynow).toHaveBeenCalledTimes(2);
  });

  it("a doubtful mobile is advised on, never blocked", () => {
    const { props } = setup({ paynowMobile: "964" });
    expect(screen.getByText(/Too short to be a phone number/)).toBeTruthy();
    expect(mobile().disabled).toBe(false);
    fireEvent.blur(mobile(), { target: { value: "964" } });
    expect(props.onSavePaynow).toHaveBeenCalledWith("paynow_mobile", "964");
  });

  it("a good mobile shows no advice", () => {
    setup({ paynowMobile: "91234567" });
    expect(screen.queryByText(/Too short|8 digits|does not look like/)).toBeNull();
  });

  it("the save result reads red on Error, green otherwise", () => {
    const { rerender, props } = setup({ paynowSaved: "Error: not allowed" });
    expect(screen.getByText("Error: not allowed").className).toMatch(/text-status-danger-text/);
    rerender(<BillingSettingsCard {...props} paynowSaved="Saved" />);
    expect(screen.getByText("Saved").className).toMatch(/text-status-success-text/);
  });

  it("a refused run-day save is said out loud, in red, and nothing when saved", () => {
    const { rerender, props } = setup({ runDayMessage: "Not saved — the run day is still 7." });
    const line = screen.getByText("Not saved — the run day is still 7.");
    expect(line.className).toMatch(/text-status-danger-text/);
    rerender(<BillingSettingsCard {...props} runDayMessage={null} />);
    expect(screen.queryByText(/Not saved|^Error:/)).toBeNull();
  });

  it("Days to pay shows the stored value and saves on blur, not per keystroke", () => {
    const { props } = setup({ paymentDays: 14 });
    const input = screen.getByLabelText("Days to pay") as HTMLInputElement;
    expect(input.value).toBe("14");
    fireEvent.change(input, { target: { value: "21" } });
    expect(props.onSavePaymentDays).not.toHaveBeenCalled();
    fireEvent.blur(input, { target: { value: "21" } });
    expect(props.onSavePaymentDays).toHaveBeenCalledWith(21);
  });

  it("Days to pay is locked and blank while unknown; a refused save is said in red", () => {
    const { rerender, props } = setup({ paymentDays: null });
    const input = screen.getByLabelText("Days to pay") as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input.value).toBe("");
    rerender(<BillingSettingsCard {...props} paymentDays={14} paymentDaysMessage="Not saved — families still have 14 days to pay." />);
    expect(screen.getByText(/families still have 14 days/).className).toMatch(/text-status-danger-text/);
  });
});
