import React from "react";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";

const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock("expo-router", () => {
  const { Text } = jest.requireActual("react-native");
  const Tabs = Object.assign(() => <Text>the parent tabs</Text>, { Screen: () => null });
  return { Tabs, router: { push: (...a: unknown[]) => mockPush(...a), replace: (...a: unknown[]) => mockReplace(...a), back: jest.fn(), canGoBack: () => true } };
});
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));
jest.mock("@/components/TabBar", () => ({ useTabScreenOptions: () => ({}), appTabIcon: () => () => null }));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: a privacy test reached the real supabase client");
});
jest.mock("@/features/family/dao/family.auth", () => ({ signOut: jest.fn(async () => ({ error: null })) }));
type Answer = { data: unknown; error: unknown };
const mockStep = jest.fn<Promise<Answer>, []>();
const mockRecord = jest.fn<Promise<Answer>, []>();
jest.mock("./dao/privacy.rpc", () => ({ fetchPrivacyStep: () => mockStep(), recordAccepted: () => mockRecord() }));

import ParentLayout from "@/app/(parent)/_layout";
import { useAppStore } from "@/store/useAppStore";
import { AcceptPolicy } from "@/components/AcceptPolicy";
import { usePrivacyCheck } from "./domain/usePrivacyCheck";

const BOX = "I accept the privacy policy, and I'm the parent or guardian of any child I add.";
const box = () => screen.getByRole("checkbox");
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const settle = () => act(async () => {});
const parent = (id: string) => ({ id, email: "p@test.local", role: "parent" as const, fullName: "P" });

beforeEach(() => {
  jest.clearAllMocks();
  mockRecord.mockResolvedValue({ data: null, error: null });
  useAppStore.getState().clearSession();
  useAppStore.getState().setSession(parent("p1"));
});

describe("the accept step", () => {
  it("starts unticked, and Continue does nothing until the box is ticked", () => {
    const onAccept = jest.fn();
    render(<AcceptPolicy title="Before you sign up" onAccept={onAccept} />);
    expect(screen.getByText(BOX)).toBeTruthy();
    expect(box().props.accessibilityState.checked).toBe(false);
    fireEvent.press(button("Continue"));
    expect(onAccept).not.toHaveBeenCalled();
    fireEvent.press(box());
    expect(box().props.accessibilityState.checked).toBe(true);
    fireEvent.press(button("Continue"));
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it("opens the full policy", () => {
    render(<AcceptPolicy title="Before you sign up" onAccept={jest.fn()} />);
    fireEvent.press(button("Read the full privacy policy"));
    expect(mockPush).toHaveBeenCalledWith("/privacy");
  });
});

describe("the parent tabs", () => {
  const open = async (answer: Answer) => {
    mockStep.mockResolvedValue(answer);
    render(<ParentLayout />);
    await settle();
  };

  it("are replaced by the accept step when the answer is must_accept, and open once it is saved", async () => {
    await open({ data: "must_accept", error: null });
    expect(screen.queryByText("the parent tabs")).toBeNull();
    fireEvent.press(box());
    fireEvent.press(button("Continue"));
    await settle();
    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(screen.getByText("the parent tabs")).toBeTruthy();
  });

  it("stay shut with a message when the acceptance is not saved", async () => {
    mockRecord.mockResolvedValue({ data: null, error: { message: "offline" } });
    await open({ data: "must_accept", error: null });
    fireEvent.press(box());
    fireEvent.press(button("Continue"));
    await settle();
    expect(screen.getByText("That could not be saved. Try again.")).toBeTruthy();
    expect(screen.queryByText("the parent tabs")).toBeNull();
    expect(button("Sign out")).toBeTruthy();
  });

  it("a save that comes back late never lets the next parent in", async () => {
    let saved: (a: Answer) => void = () => undefined;
    mockRecord.mockReturnValue(new Promise((done) => (saved = done)));
    await open({ data: "must_accept", error: null });
    fireEvent.press(box());
    fireEvent.press(button("Continue"));
    await act(async () => useAppStore.getState().setSession(parent("p2")));
    await act(async () => saved({ data: null, error: null }));
    expect(screen.queryByText("the parent tabs")).toBeNull();
  });

  it.each([
    ["an error, as when the database change is missing", { data: null, error: { code: "PGRST202" } }],
    ["an answer it doesn't know", { data: "something new", error: null }],
    ["no answer", { data: null, error: null }],
    ["none", { data: "none", error: null }],
    ["note", { data: "note", error: null }],
  ])("open on %s", async (_name, answer) => {
    await open(answer);
    expect(screen.getByText("the parent tabs")).toBeTruthy();
  });

  it("open when the question never reaches the database", async () => {
    mockStep.mockRejectedValue(new Error("offline"));
    render(<ParentLayout />);
    await settle();
    expect(screen.getByText("the parent tabs")).toBeTruthy();
  });

  it("open while the answer is still on its way", async () => {
    mockStep.mockReturnValue(new Promise(() => undefined));
    render(<ParentLayout />);
    await settle();
    expect(screen.getByText("the parent tabs")).toBeTruthy();
  });
});

describe("the check", () => {
  it("never gives one parent's late answer to the next parent", async () => {
    let answer: (a: Answer) => void = () => undefined;
    mockStep.mockReturnValueOnce(new Promise((done) => (answer = done))).mockResolvedValue({ data: "none", error: null });
    const { result } = renderHook(() => usePrivacyCheck());
    act(() => useAppStore.getState().setSession(parent("p2")));
    await act(async () => answer({ data: "must_accept", error: null }));
    expect(result.current).toBe("none");
  });

  it("never leaves one parent's answer standing for the next, even when theirs can't be read", async () => {
    mockStep.mockResolvedValueOnce({ data: "must_accept", error: null }).mockResolvedValue({ data: null, error: { message: "offline" } });
    const { result } = renderHook(() => usePrivacyCheck());
    await settle();
    expect(result.current).toBe("must_accept");
    await act(async () => useAppStore.getState().setSession(parent("p2")));
    expect(result.current).toBe("none");
  });

  it("signing out clears the answer", () => {
    useAppStore.getState().setPrivacyStep("must_accept");
    useAppStore.getState().clearSession();
    expect(useAppStore.getState().privacyStep).toBe("none");
  });
});
