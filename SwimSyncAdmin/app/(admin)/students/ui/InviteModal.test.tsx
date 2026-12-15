import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { InviteModal } from "./InviteModal";
import type { InviteState } from "../domain/useInvite";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

function state(over: Partial<InviteState> = {}): InviteState {
  return {
    inviting: { id: "s1", full_name: "Kai" },
    inviteEmail: "mum@x.sg",
    setInviteEmail: vi.fn(),
    inviteBusy: false,
    inviteResult: null,
    inviteSent: false,
    open: vi.fn(),
    close: vi.fn(),
    handleInviteParent: vi.fn(),
    ...over,
  } as unknown as InviteState;
}

describe("InviteModal — once sent, Done is the primary act and Send invite is gone", () => {
  it("after sending there is no Send invite; Done closes and Resend email re-sends", () => {
    const invite = state({ inviteSent: true, inviteResult: "Invite sent to mum@x.sg" });
    render(<InviteModal invite={invite} />);
    expect(screen.queryByRole("button", { name: "Send invite" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(invite.close).toHaveBeenCalledTimes(1);
    expect(invite.handleInviteParent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Resend email" }));
    expect(invite.handleInviteParent).toHaveBeenCalledTimes(1);
  });

  it("before sending, Send invite is offered and Done is not", () => {
    const invite = state();
    render(<InviteModal invite={invite} />);
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send invite" }));
    expect(invite.handleInviteParent).toHaveBeenCalledTimes(1);
  });
});
