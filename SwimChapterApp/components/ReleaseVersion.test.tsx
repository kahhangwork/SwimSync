import { AppState, Platform } from "react-native";
import React from "react";
import { render, screen, act } from "@testing-library/react-native";
import { ReleaseVersion } from "./ReleaseVersion";

let mockBlur: (() => void) | undefined;
let mockFocus: () => void;
jest.mock("expo-router", () => ({
  useFocusEffect: (fn: () => (() => void) | undefined) => {
    require("react").useEffect(() => {
      mockFocus = () => {
        mockBlur?.();
        mockBlur = fn();
      };
      mockFocus();
      return () => {
        mockBlur?.();
        mockBlur = undefined;
      };
    }, [fn]);
  },
}));

it("refreshes on screen focus and preserves the build offline", async () => {
  const spy = jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ version: "v1.0.1" }),
    } as Response)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ version: "v1.0.2" }),
    } as Response)
    .mockRejectedValue(new Error("offline"));
  try {
    render(<ReleaseVersion build="abc12345" />);
    await screen.findByText(/Live v1.0.1/);
    act(() => {
      mockFocus();
    });
    await screen.findByText(/Live v1.0.2/);
    act(() => {
      mockFocus();
    });
    await screen.findByText(/Live unavailable/);
    expect(screen.getByText(/Build abc12345/)).toBeTruthy();
  } finally {
    spy.mockRestore();
  }
});

const originalOS = Platform.OS;
const originalAdd = window.addEventListener;
const originalRemove = window.removeEventListener;

afterEach(() => {
  Platform.OS = originalOS;
  window.addEventListener = originalAdd;
  window.removeEventListener = originalRemove;
  jest.restoreAllMocks();
});

function release(version: string) {
  return { ok: true, json: async () => ({ version }) } as Response;
}

it("refreshes on browser focus and ignores a late response", async () => {
  Platform.OS = "web";
  const add = jest.fn();
  const remove = jest.fn();
  window.addEventListener = add;
  window.removeEventListener = remove;
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const fetch = jest
    .spyOn(global, "fetch")
    .mockReturnValueOnce(pending)
    .mockResolvedValue(release("v1.0.2"));
  render(<ReleaseVersion build="abc12345" />);
  expect(add).toHaveBeenCalledWith("focus", expect.any(Function));
  const focus = add.mock.calls.find(([name]) => name === "focus")![1];
  act(() => {
    focus();
  });
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
  await screen.findByText(/Live v1.0.2/);
  await act(async () => {
    finish(release("v1.0.1"));
  });
  expect(screen.getByText(/Live v1.0.2/)).toBeTruthy();
  act(() => {
    mockBlur?.();
  });
  expect(remove).toHaveBeenCalledWith("focus", focus);
});

it("refreshes on native activation and cancels on screen blur", async () => {
  Platform.OS = "ios";
  const remove = jest.fn();
  const subscribe = jest
    .spyOn(AppState, "addEventListener")
    .mockClear()
    .mockReturnValue({ remove });
  const fetch = jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(release("v1.0.1"))
    .mockResolvedValue(release("v1.0.2"));
  render(<ReleaseVersion build="abc12345" />);
  await screen.findByText(/Live v1.0.1/);
  expect(subscribe).toHaveBeenCalledWith("change", expect.any(Function));
  const change = subscribe.mock.calls[0][1];
  act(() => {
    change("background");
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  act(() => {
    change("active");
  });
  await screen.findByText(/Live v1.0.2/);
  act(() => {
    mockBlur?.();
  });
  expect(remove).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[1][1]?.signal?.aborted).toBe(true);
});
