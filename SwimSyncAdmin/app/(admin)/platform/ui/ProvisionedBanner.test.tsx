import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProvisionedBanner } from "./ProvisionedBanner";

const BASE = {
  businessName: "Delta Swim",
  joinCode: "SWIM-DDDD",
  adminEmail: "dee@delta.test",
  emailSent: true,
  inviteLink: null as string | null,
};

function panel(over: Partial<typeof BASE> = {}) {
  render(<ProvisionedBanner provisioned={{ ...BASE, ...over }} onDismiss={vi.fn()} />);
  const h3 = screen.getByRole("heading", { level: 3, name: /is set up/ });
  return h3.parentElement!;
}

describe("ProvisionedBanner", () => {
  it("the heading's parent is the panel: it holds the join code and the delivery sentence", () => {
    const p = panel();
    expect(p.textContent).toContain("SWIM-DDDD");
    expect(p.textContent).toContain("An invite to set a password was sent to");
    expect(p.textContent).toContain("dee@delta.test");
  });

  it("an unsent invite shows the warning and the one-time link inside the panel, never the success sentence", () => {
    const p = panel({ emailSent: false, inviteLink: "https://app.swimchapter.com/invite/xyz" });
    expect(p.textContent).toContain("No invite email was sent.");
    expect(p.textContent).toContain("https://app.swimchapter.com/invite/xyz");
    expect(p.textContent).not.toContain("An invite to set a password was sent to");
  });
});
