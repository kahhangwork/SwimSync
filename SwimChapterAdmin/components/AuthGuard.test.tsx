import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { readDraft, writeDraft } from "@/lib/settingsDrafts";

const h = vi.hoisted(() => ({
  replace: vi.fn(),
  readTwoStep: vi.fn(),
  forgetSignIn: vi.fn(),
  path: "/students",
  user: "ann",
  tell: (_event: string) => {},
}));
vi.mock("next/navigation", () => {
  const router = { replace: (href: string) => h.replace(href) };
  return { useRouter: () => router, usePathname: () => h.path };
});
vi.mock("@/lib/twoStep.auth", () => ({ readTwoStep: h.readTwoStep, forgetSignIn: () => h.forgetSignIn() }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: h.user } } } }),
      onAuthStateChange: (listen: (event: string) => void) => {
        h.tell = listen;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
  },
}));

import { AuthGuard } from "./AuthGuard";

const say = (value: string) => h.readTwoStep.mockResolvedValue({ value, error: null });

beforeEach(() => {
  h.replace = vi.fn();
  h.forgetSignIn = vi.fn();
  h.path = "/students";
  h.user = "ann";
  say("ok");
});

function Page({ onLoad }: { onLoad: () => void }) {
  onLoad();
  return <p>Student list</p>;
}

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

it.each(["needs_code", "needs_setup", "needs_backup"])("%s: no admin page starts, and the two-step page opens", async (answer) => {
  say(answer);
  const onLoad = vi.fn();
  render(<AuthGuard><Page onLoad={onLoad} /></AuthGuard>);
  await act(async () => {});
  expect(onLoad).not.toHaveBeenCalled();
  expect(h.replace).toHaveBeenCalledWith("/two-step?next=%2Fstudents");
});

it("a sign-in that was ended elsewhere is forgotten, and the login page opens", async () => {
  say("signed_out");
  const onLoad = vi.fn();
  render(<AuthGuard><Page onLoad={onLoad} /></AuthGuard>);
  await act(async () => {});
  expect(onLoad).not.toHaveBeenCalled();
  expect(h.forgetSignIn).toHaveBeenCalledTimes(1);
  expect(h.replace.mock.calls).toEqual([["/login"]]);
});

it("starts no admin page while the answer is still loading", async () => {
  h.readTwoStep.mockReturnValue(new Promise(() => {}));
  const onLoad = vi.fn();
  render(<AuthGuard><Page onLoad={onLoad} /></AuthGuard>);
  await act(async () => {});
  expect(onLoad).not.toHaveBeenCalled();
});

it("a failed check shows a retry, never the admin page", async () => {
  h.readTwoStep.mockResolvedValue({ value: null, error: "We couldn't check that." });
  const onLoad = vi.fn();
  render(<AuthGuard><Page onLoad={onLoad} /></AuthGuard>);
  await act(async () => {});
  expect(screen.getByRole("alert").textContent).toBe("We couldn't check that.");
  expect(onLoad).not.toHaveBeenCalled();
  say("ok");
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
  expect(screen.getByText("Student list")).toBeTruthy();
});

it("asks again on the next page, and closes when a code is now needed", async () => {
  const view = render(<AuthGuard><p>Student list</p></AuthGuard>);
  await act(async () => {});
  expect(screen.getByText("Student list")).toBeTruthy();
  say("needs_setup");
  h.path = "/classes";
  view.rerender(<AuthGuard><p>Class list</p></AuthGuard>);
  await act(async () => {});
  expect(screen.queryByText("Class list")).toBeNull();
  expect(h.replace).toHaveBeenCalledWith("/two-step?next=%2Fclasses");
});

it("a failed check on the next page closes it, but a failed check behind an open page leaves it", async () => {
  const view = render(<AuthGuard><p>Student list</p></AuthGuard>);
  await act(async () => {});
  h.readTwoStep.mockResolvedValue({ value: null, error: "We couldn't check that." });
  await act(async () => {
    h.tell("TOKEN_REFRESHED");
    await new Promise((done) => setTimeout(done, 5));
  });
  expect(screen.getByText("Student list")).toBeTruthy();
  h.path = "/classes";
  view.rerender(<AuthGuard><p>Class list</p></AuthGuard>);
  await act(async () => {});
  expect(screen.queryByText("Class list")).toBeNull();
  expect(screen.getByRole("alert").textContent).toBe("We couldn't check that.");
});

it("another account signing in from a second tab never keeps the first one's page", async () => {
  function Loaded() {
    const [whose] = useState(h.user);
    return <p>{`${whose}'s students`}</p>;
  }
  render(<AuthGuard><Loaded /></AuthGuard>);
  await act(async () => {});
  expect(screen.getByText("ann's students")).toBeTruthy();
  h.user = "bea";
  const change = () => act(async () => {
    h.tell("SIGNED_IN");
    await new Promise((done) => setTimeout(done, 5));
  });
  await change();
  expect(screen.getByText("bea's students")).toBeTruthy();
  h.user = "cat";
  h.readTwoStep.mockResolvedValue({ value: null, error: "We couldn't check that." });
  await change();
  expect(screen.queryByText("bea's students")).toBeNull();
});

it("asks again when the sign-in refreshes", async () => {
  vi.useFakeTimers();
  try {
    render(<AuthGuard><p>Student list</p></AuthGuard>);
    await act(async () => {});
    say("needs_code");
    await act(async () => {
      h.tell("TOKEN_REFRESHED");
      await vi.runAllTimersAsync();
    });
    expect(screen.queryByText("Student list")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it.each(["SIGNED_IN", "PASSWORD_RECOVERY"])("asks again when another tab changes the sign-in (%s)", async (event) => {
  vi.useFakeTimers();
  try {
    render(<AuthGuard><p>Student list</p></AuthGuard>);
    await act(async () => {});
    say("needs_code");
    await act(async () => {
      h.tell(event);
      await vi.runAllTimersAsync();
    });
    expect(screen.queryByText("Student list")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("keeps the page's filters for after the code", async () => {
  window.history.replaceState(null, "", "/students?status=active");
  say("needs_code");
  render(<AuthGuard>page</AuthGuard>);
  await act(async () => {});
  window.history.replaceState(null, "", "/");
  expect(h.replace).toHaveBeenCalledWith("/two-step?next=%2Fstudents%3Fstatus%3Dactive");
});
