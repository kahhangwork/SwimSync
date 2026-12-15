import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RowMenu, RowMenuItem } from "./RowMenu";


describe("RowMenu", () => {
  it("items appear only once the trigger is pressed", () => {
    render(
      <RowMenu>
        <RowMenuItem onClick={() => {}}>Void</RowMenuItem>
      </RowMenu>
    );
    expect(screen.queryByRole("button", { name: "Void" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByRole("button", { name: "Void" })).toBeTruthy();
  });

  it("an item runs its handler and closes the menu", () => {
    const onVoid = vi.fn();
    render(
      <RowMenu>
        <RowMenuItem onClick={onVoid}>Void</RowMenuItem>
      </RowMenu>
    );
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("button", { name: "Void" }));
    expect(onVoid).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Void" })).toBeNull();
  });

  it("Escape closes it", () => {
    render(
      <RowMenu>
        <RowMenuItem>Void</RowMenuItem>
      </RowMenu>
    );
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Void" })).toBeNull();
  });

  it("a scroll keeps it open (an item scrolled into view to be pressed must still be there)", () => {
    render(
      <RowMenu>
        <RowMenuItem>Void</RowMenuItem>
      </RowMenu>
    );
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.scroll(window);
    expect(screen.getByRole("button", { name: "Void" })).toBeTruthy();
  });

  it("an empty map or a false child is no item — no trigger", () => {
    const none: string[] = [];
    const { container } = render(
      <RowMenu>
        {none.map((n) => (
          <RowMenuItem key={n}>{n}</RowMenuItem>
        ))}
        {false}
      </RowMenu>
    );
    expect(container.innerHTML).toBe("");
  });

  it("Escape returns focus to the trigger", () => {
    render(
      <RowMenu>
        <RowMenuItem>Void</RowMenuItem>
      </RowMenu>
    );
    const trig = screen.getByRole("button", { name: "More actions" });
    fireEvent.click(trig);
    screen.getByRole("button", { name: "Void" }).focus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.activeElement).toBe(trig);
  });

  it("no items, no trigger", () => {
    const { container } = render(<RowMenu>{false}</RowMenu>);
    expect(container.innerHTML).toBe("");
  });

  it("Escape closes the menu, not the drawer around it", () => {
    const onWindowEscape = vi.fn();
    const l = (e: KeyboardEvent) => e.key === "Escape" && onWindowEscape();
    window.addEventListener("keydown", l);
    render(
      <RowMenu>
        <RowMenuItem onClick={() => {}}>Rename…</RowMenuItem>
      </RowMenu>
    );
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.keyDown(document, { key: "Escape" });
    window.removeEventListener("keydown", l);
    expect(screen.queryByRole("button", { name: "Rename…" })).toBeNull();
    expect(onWindowEscape).not.toHaveBeenCalled();
  });
});

describe("RowMenu placement", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function openAt(triggerTop: number, viewport: number, panelHeight: number) {
    vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(viewport);
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(panelHeight);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      top: triggerTop, bottom: triggerTop + 30, left: 870, right: 900,
      width: 30, height: 30, x: 870, y: triggerTop, toJSON() {},
    } as DOMRect);
    render(
      <RowMenu>
        <RowMenuItem>Void</RowMenuItem>
      </RowMenu>
    );
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    const panel = document.querySelector("[data-row-menu]") as HTMLElement;
    return parseFloat(panel.style.top);
  }

  it("flips above the trigger when the panel would run off the bottom of the viewport", () => {
    const top = openAt(700, 768, 120);
    expect(top).toBeLessThan(700);
    expect(top + 120).toBeLessThanOrEqual(700);
  });

  it("opens below the trigger when there is room", () => {
    expect(openAt(100, 768, 120)).toBeGreaterThanOrEqual(130);
  });
});
