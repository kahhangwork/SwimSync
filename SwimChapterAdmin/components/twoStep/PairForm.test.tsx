import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { QR_GONE } from "@/lib/twoStep";

const h = vi.hoisted(() => ({ startPairing: vi.fn(), finishPairing: vi.fn() }));
vi.mock("@/lib/twoStep.auth", () => h);

import { PairForm } from "./PairForm";

it("a QR code replaced in another tab can be shown again", async () => {
  h.startPairing.mockResolvedValue({ value: { id: "a", picture: "data:x", key: "KEY" }, error: null });
  h.finishPairing.mockResolvedValue(QR_GONE);
  const onDone = vi.fn();
  render(<PairForm name="Main" onDone={onDone} />);
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Show QR code" })));
  fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "123456" } });
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Finish" })));
  expect(screen.getByRole("alert").textContent).toBe(QR_GONE);
  expect(screen.getByRole("button", { name: "Show QR code" })).toBeTruthy();
  expect(onDone).not.toHaveBeenCalled();
});
