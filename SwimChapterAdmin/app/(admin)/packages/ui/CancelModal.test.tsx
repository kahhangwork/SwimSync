import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Purchase } from "../types";
import { CancelModal } from "./CancelModal";

it.each(["active", "pending"])("identifies the %s purchase before cancellation", status => {
  const cancelling = { status, parent_name: "Family Alpha", name: "Squad 10",
    reference_number: "PKG-2026-0100", value_remaining: 120 } as Purchase;
  const { container } = render(<CancelModal cancelling={cancelling} busy={false}
    setCancelling={vi.fn()} cancelPurchase={vi.fn()} />);
  expect(container.textContent).toContain(cancelling.parent_name);
  expect(container.textContent).toContain(cancelling.name);
  expect(container.textContent).toContain(cancelling.reference_number);
});
