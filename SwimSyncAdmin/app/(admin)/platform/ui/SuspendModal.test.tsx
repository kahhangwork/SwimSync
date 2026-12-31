import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SuspendModal } from "./SuspendModal";

function setup(suspended: boolean, suspendError: string | null = null) {
  render(
    <SuspendModal
      suspendModal={{ tenantId: "t1", tenantName: "Alpha Swim", suspended }}
      suspendBusy={false}
      suspendError={suspendError}
      onConfirm={vi.fn()}
      onClose={vi.fn()}
    />
  );
}

describe("SuspendModal", () => {
  it("the suspend dialog carries the accepted-consequence copy: the app goes dark and already-sent invoice links keep working", () => {
    setup(false);
    expect(screen.getByText(/goes dark/)).toBeTruthy();
    expect(screen.getByText("Already-sent invoice links keep working")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Suspend this business" })).toBeTruthy();
  });

  it("the unsuspend dialog offers Unsuspend this business", () => {
    setup(true);
    expect(screen.getByRole("button", { name: "Unsuspend this business" })).toBeTruthy();
    expect(screen.queryByText(/goes dark/)).toBeNull();
  });

  it("cannot be closed while the request is running", () => {
    const onClose = vi.fn();
    render(
      <SuspendModal
        suspendModal={{ tenantId: "t1", tenantName: "Alpha Swim", suspended: false }}
        suspendBusy
        suspendError={null}
        onConfirm={vi.fn()}
        onClose={onClose}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("an error renders with the confirm button still there to retry", () => {
    setup(false, "Ban missed — press again.");
    expect(screen.getByText("Ban missed — press again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Suspend this business" })).toBeTruthy();
  });
});
