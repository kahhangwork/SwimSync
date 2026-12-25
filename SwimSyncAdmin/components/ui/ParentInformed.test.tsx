import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ParentInformed } from "./ParentInformed";

it("shows when the message arrived in Singapore time, not midnight", () => {
  render(<ParentInformed receivedAt="2026-12-23T17:05:00Z" />);
  expect(screen.getByText("Parent informed").title).toBe("Received 24 Dec, 1:05 AM");
});
