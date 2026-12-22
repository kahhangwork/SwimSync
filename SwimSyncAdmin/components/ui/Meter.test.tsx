import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { Meter } from "./Meter";

const show = (meter: React.ReactElement) => {
  const { container } = render(meter);
  const bar = container.querySelector<HTMLElement>("[aria-hidden=true]");
  return { text: container.textContent, bar, width: (bar?.firstElementChild as HTMLElement | undefined)?.style.width };
};

describe("Meter", () => {
  it("a cell reads the same with and without it", () => {
    const before = render(<p>Places: 3 of 6</p>).container.textContent;
    const after = render(<p>Places: <Meter value={3} max={6} /></p>).container.textContent;
    expect(after).toBe(before);
  });

  it("shows the number beside the bar, outside what it hides", () => {
    const { bar, width } = show(<Meter value={3} max={6} />);
    expect(width).toBe("50%");
    expect(bar!.textContent).toBe("");
    expect(bar!.nextSibling!.textContent).toBe("3 of 6");
  });

  it("a label replaces the text and keeps the bar", () => {
    const { text, width } = show(<Meter value={2} max={8} label="2 lessons left" />);
    expect([text, width]).toEqual(["2 lessons left", "25%"]);
  });

  it.each([[9, "100%"], [-2, "0%"]])("%i of 6 fills %s", (value, width) => {
    expect(show(<Meter value={value} max={6} />)).toMatchObject({ text: `${value} of 6`, width });
  });

  it("no maximum shows the text with no bar", () => {
    expect(show(<Meter value={3} max={null} />)).toMatchObject({ text: "3", bar: null });
    expect(show(<Meter value={0} max={0} />)).toMatchObject({ text: "0 of 0", bar: null });
    expect(show(<Meter value={3} max={null} label="3, no limit" />)).toMatchObject({ text: "3, no limit", bar: null });
  });

  it("takes a control as its label, and shows it without a bar when the maximum is unknown", () => {
    const label = <button type="button">3 enrolled</button>;
    expect(show(<Meter value={3} max={6} label={label} />)).toMatchObject({ text: "3 enrolled", width: "50%" });
    expect(show(<Meter value={3} max={null} label={label} />)).toMatchObject({ text: "3 enrolled", bar: null });
  });
});
