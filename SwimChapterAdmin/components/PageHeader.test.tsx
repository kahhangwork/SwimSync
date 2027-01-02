import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PageHeader } from "./PageHeader";

describe("PageHeader", () => {
  it("makes a lesson's details part of the title", () => {
    const when = "Sat 19 Dec 2026";
    render(<PageHeader title="Saturday Beginners" subtitle={`${when}, 10:00 AM`} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Saturday Beginners · Sat 19 Dec 2026, 10:00 AM");
  });

  it("puts the total under the bar, on the button's row", () => {
    render(<PageHeader title="Coaches" count={<p>Total coaches: 3</p>} action={<button>New coach</button>} />);
    const row = screen.getByTestId("title-links");
    expect(row.contains(screen.getByText("Total coaches: 3"))).toBe(true);
    expect(row.contains(screen.getByRole("button", { name: "New coach" }))).toBe(true);
  });

  it("puts the back link after the title bar, never in it or above it", () => {
    render(<PageHeader title="Saturday Beginners" back={{ href: "/calendar", label: "Calendar" }} />);
    const bar = screen.getByTestId("title-bar");
    const link = screen.getByRole("link", { name: "Calendar" });
    expect(link.getAttribute("href")).toBe("/calendar");
    expect(bar.contains(link)).toBe(false);
    expect(bar.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps the buttons and the related link out of the bar, on the row under it", () => {
    render(
      <PageHeader
        title="Saturday Beginners"
        back={{ href: "/calendar", label: "Calendar" }}
        related={{ href: "/classes", label: "Classes page" }}
        action={<button>New class</button>}
      />
    );
    const row = screen.getByTestId("title-links");
    expect(row.contains(screen.getByRole("link", { name: "Calendar" }))).toBe(true);
    expect(row.contains(screen.getByRole("link", { name: "Classes page" }))).toBe(true);
    const button = screen.getByRole("button", { name: "New class" });
    expect(row.contains(button)).toBe(true);
    expect(screen.getByTestId("title-bar").contains(button)).toBe(false);
  });
});
