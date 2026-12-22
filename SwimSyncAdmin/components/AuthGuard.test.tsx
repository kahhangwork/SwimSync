import { act, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { readDraft, writeDraft } from "@/lib/settingsDrafts";

const h = vi.hoisted(() => ({ replace: vi.fn(), tell: (_event: string) => {} }));
vi.mock("next/navigation", () => {
  const router = { replace: h.replace };
  return { useRouter: () => router };
});
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: {} } }),
      onAuthStateChange: (listen: (event: string) => void) => {
        h.tell = listen;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
  },
}));

import { AuthGuard } from "./AuthGuard";

it("forgets unsaved settings when you sign out anywhere, such as another tab", async () => {
  const owner = { userId: "u1", tenantId: "t1" };
  writeDraft(owner, "coach-pay", { day: 6 });
  render(<AuthGuard>page</AuthGuard>);
  await act(async () => {});
  expect(readDraft(owner, "coach-pay")).toEqual({ day: 6 });
  act(() => h.tell("SIGNED_OUT"));
  expect(readDraft(owner, "coach-pay")).toBeNull();
  expect(h.replace).toHaveBeenCalledWith("/login");
});
