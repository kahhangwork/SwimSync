import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Drawer } from "../Drawer";
import { InfoTip } from "./InfoTip";

it("isolates help from an edited form, row and drawer", () => {
  const write = vi.fn();
  const select = vi.fn();
  const close = vi.fn();
  render(
    <Drawer open title="Settings" onClose={close}>
      <form onSubmit={e => { e.preventDefault(); write(); }}>
        <input defaultValue="initial" onBlur={write} />
        <div onClick={select}>
          <InfoTip about="rates" text="Rate details" />
        </div>
      </form>
    </Drawer>
  );
  const input = screen.getByRole("textbox") as HTMLInputElement;
  input.focus();
  fireEvent.change(input, { target: { value: "draft" } });
  const trigger = screen.getByRole("button", { name: "About rates" });
  expect(trigger.getAttribute("type")).toBe("button");
  for (const action of ["outside", "trigger", "escape"]) {
    expect(fireEvent.mouseDown(trigger)).toBe(false);
    fireEvent.click(trigger);
    expect(screen.getByText("Rate details")).toBeTruthy();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    if (action === "outside") fireEvent.click(screen.getByTestId("help-backdrop"));
    if (action === "trigger") fireEvent.click(trigger);
    if (action === "escape") fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Rate details")).toBeNull();
    expect(input.value).toBe("draft");
    expect(close).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  }
  trigger.focus();
  fireEvent.click(trigger);
  expect(fireEvent.mouseDown(screen.getByText("Rate details"))).toBe(false);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(trigger);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(document.activeElement).toBe(trigger);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(close).toHaveBeenCalledTimes(1);
});
