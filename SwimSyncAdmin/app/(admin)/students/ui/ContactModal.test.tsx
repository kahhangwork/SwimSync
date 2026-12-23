import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { ContactModal } from "./ContactModal";
import type { ContactState } from "../domain/useContact";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

function base(over: Partial<ContactState> = {}): ContactState {
  return {
    contactFor: { id: "s1", full_name: "Kai" },
    contactLoading: false,
    contactClaimed: false,
    contactName: "Sarah Lim",
    setContactName: vi.fn(),
    contactPhone: "9123 4567",
    setContactPhone: vi.fn(),
    contactEmail: "sarah@x.sg",
    setContactEmail: vi.fn(),
    contactParents: [],
    parentEdits: {},
    setParentField: vi.fn(),
    parentBusy: null,
    parentError: null,
    parentSaved: null,
    confirmUnlink: null,
    setConfirmUnlink: vi.fn(),
    saveParent: vi.fn(),
    unlinkParent: vi.fn(),
    pendingClaims: 0,
    contactBusy: false,
    contactError: null,
    contactLoadFailed: false,
    openContact: vi.fn(),
    close: vi.fn(),
    handleSaveContact: vi.fn(),
    ...over,
  } as unknown as ContactState;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ContactModal — a pending claim locks the provisional details", () => {
  it("with a pending claim the details are read-only, say why, link to Parent requests, and offer no Save", () => {
    render(<ContactModal contact={base({ pendingClaims: 1 })} />);
    expect(screen.getByText(/A parent is currently claiming this child, so these details are locked\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Parent requests" }).getAttribute("href")).toBe("/claims");
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Save/ })).toBeNull();
    expect(screen.getByText("+65 9123 4567")).toBeTruthy();
  });

  it("without a pending claim the same details are editable with a Save", () => {
    render(<ContactModal contact={base({ pendingClaims: 0 })} />);
    expect(screen.queryByText(/so these details are locked/)).toBeNull();
    expect(screen.getAllByRole("textbox")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Save contact details" })).toBeTruthy();
  });
});

describe("ContactModal — Unlink is two inline steps and removes only that parent", () => {
  function Harness({ unlinkParent }: { unlinkParent: (id: string) => void }) {
    const [confirmUnlink, setConfirmUnlink] = useState<string | null>(null);
    const contact = base({
      contactClaimed: true,
      contactParents: [
        { id: "p1", full_name: "Sarah Lim", email: "s@x.sg", phone: null },
        { id: "p2", full_name: "Tom Lim", email: "t@x.sg", phone: null },
      ],
      parentEdits: { p1: { name: "Sarah Lim", phone: "" }, p2: { name: "Tom Lim", phone: "" } },
      confirmUnlink,
      setConfirmUnlink,
      unlinkParent: unlinkParent as ContactState["unlinkParent"],
    });
    return <ContactModal contact={contact} />;
  }

  it("the first press only asks inline; Yes, unlink then removes THAT parent, and no window.confirm is used", () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    const unlinkParent = vi.fn();
    render(<Harness unlinkParent={unlinkParent} />);
    expect(screen.queryByRole("button", { name: "Yes, unlink" })).toBeNull();
    const unlinkButtons = screen.getAllByRole("button", { name: "Wrong parent? Unlink from this child" });
    expect(unlinkButtons).toHaveLength(2);
    fireEvent.click(unlinkButtons[1]);
    expect(unlinkParent).not.toHaveBeenCalled();
    expect(screen.getByText(/Remove Tom Lim from/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Yes, unlink" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Yes, unlink" }));
    expect(unlinkParent).toHaveBeenCalledTimes(1);
    expect(unlinkParent).toHaveBeenCalledWith("p2");
    expect(confirm).not.toHaveBeenCalled();
  });
});
