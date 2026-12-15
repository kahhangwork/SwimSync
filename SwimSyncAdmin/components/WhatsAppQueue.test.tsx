import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { WhatsAppQueue, type WaQueueRow } from "@/components/WhatsAppQueue";

// The queue is shared by invoice reminders and package offers. `priority`
// (overdue invoices first, OVERDUE_INVOICES_PLAN.md) must leave a caller that
// passes none — package offers — in exactly the order it had.
function nextName(rows: WaQueueRow[]): string | null {
  render(
    <WhatsAppQueue open onClose={() => {}} title="Q" intro="i" rows={rows} onOpenChat={() => {}} />
  );
  return screen.getByRole("button", { name: /Open next chat/ }).textContent;
}

const row = (id: string, over: Partial<WaQueueRow> = {}): WaQueueRow => ({
  id,
  parentName: id,
  waNumber: "6591234567",
  ...over,
});

describe("WhatsAppQueue ordering", () => {
  it("without priority: never-opened first, then oldest stamp (unchanged)", () => {
    expect(
      nextName([
        row("Opened", { openedStamp: "2026-11-01T02:00:00Z" }),
        row("Fresh"),
      ])
    ).toContain("Fresh");
  });

  it("a higher priority goes first, even ahead of a never-opened row", () => {
    expect(
      nextName([
        row("Fresh"),
        row("Overdue", { priority: 1, openedStamp: "2026-11-01T02:00:00Z" }),
      ])
    ).toContain("Overdue");
  });
});

describe("WhatsAppQueue ordering between stamped rows", () => {
  it("of two previously-opened rows, the older stamp is next even when listed second", () => {
    expect(
      nextName([
        row("Newer", { openedStamp: "2026-11-20T02:00:00Z" }),
        row("Older", { openedStamp: "2026-11-01T02:00:00Z" }),
      ])
    ).toContain("Older");
  });
});

describe("WhatsAppQueue — opening a chat records 'opened', never 'sent'", () => {
  function Q({ open, onOpenChat }: { open: boolean; onOpenChat: (id: string) => void }) {
    return (
      <WhatsAppQueue
        open={open}
        onClose={() => {}}
        title="Q"
        intro="i"
        rows={[row("Ana"), row("Ben")]}
        onOpenChat={onOpenChat}
      />
    );
  }

  it("an opened row stays listed, the counter says opened, and a new round can open it again", () => {
    const onOpenChat = vi.fn();
    const view = render(<Q open onOpenChat={onOpenChat} />);

    fireEvent.click(screen.getByRole("button", { name: /Open next chat — Ana/ }));
    expect(onOpenChat).toHaveBeenLastCalledWith("Ana");
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.getByText("opened")).toBeTruthy();
    expect(screen.getByText(/1 of 2 chats opened this round/)).toBeTruthy();
    expect(screen.queryByText(/sent/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Open next chat — Ben/ }));
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.getByText("Ben")).toBeTruthy();
    expect(screen.getByText(/2 of 2 chats opened this round/)).toBeTruthy();

    view.rerender(<Q open={false} onOpenChat={onOpenChat} />);
    view.rerender(<Q open onOpenChat={onOpenChat} />);
    expect(screen.getByText(/0 of 2 chats opened this round/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Open next chat — Ana/ }));
    expect(onOpenChat).toHaveBeenCalledTimes(3);
    expect(onOpenChat).toHaveBeenLastCalledWith("Ana");
  });
});
