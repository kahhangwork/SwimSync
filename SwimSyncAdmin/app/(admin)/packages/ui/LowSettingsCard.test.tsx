import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import { render, screen, fireEvent, waitFor, act, renderHook } from "@testing-library/react";
import { useLowSettings } from "../domain/useLowSettings";
import { LowSettingsCard } from "./LowSettingsCard";

const { writes, updateLowPackageLessons, updatePackageExpiryDays } = vi.hoisted(() => {
  const writes: { resolve: (r: { error: unknown }) => void; n: number }[] = [];
  const pending = (_t: string, n: number) =>
    new Promise<{ error: unknown }>((resolve) => writes.push({ resolve, n }));
  return {
    writes,
    updateLowPackageLessons: vi.fn(pending),
    updatePackageExpiryDays: vi.fn(pending),
  };
});

let tenant: Mock;
let load: Mock;
vi.mock("../dao/packages.rpc", () => ({ myTenantId: () => tenant() }));
vi.mock("../dao/packages.repo", () => ({
  loadLowSettings: (id: string) => load(id),
  updateLowPackageLessons,
  updatePackageExpiryDays,
}));

function Harness() {
  return <LowSettingsCard low={useLowSettings()} />;
}

async function setup() {
  render(<Harness />);
  const field = screen.getByLabelText("Low-package threshold in lessons") as HTMLInputElement;
  await waitFor(() => expect(field.disabled).toBe(false));
  expect(field.value).toBe("3");
  return field;
}

const type = (field: HTMLInputElement, v: string) => fireEvent.change(field, { target: { value: v } });

beforeEach(() => {
  tenant = vi.fn().mockResolvedValue("t1");
  load = vi.fn().mockResolvedValue({
    data: { low_package_lessons: 3, package_expiry_warning_days: 14 }, error: null,
  });
  writes.length = 0;
  updateLowPackageLessons.mockClear();
  updatePackageExpiryDays.mockClear();
});

describe("LowSettingsCard — save on leave, not per keystroke", () => {
  it("typing 2 then 20 saves nothing until blur, then saves 20 exactly once", async () => {
    const field = await setup();
    type(field, "2");
    type(field, "20");
    expect(updateLowPackageLessons).not.toHaveBeenCalled();
    fireEvent.blur(field);
    await waitFor(() => expect(updateLowPackageLessons).toHaveBeenCalledTimes(1));
    expect(updateLowPackageLessons).toHaveBeenCalledWith("t1", 20);
  });

  it("Enter saves too", async () => {
    const field = await setup();
    field.focus();
    type(field, "5");
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(updateLowPackageLessons).toHaveBeenCalledWith("t1", 5));
  });

  it("an empty field never saves 0 (§7.22), and an unchanged value sends nothing", async () => {
    const field = await setup();
    type(field, "");
    fireEvent.blur(field);
    type(field, "3");
    fireEvent.blur(field);
    await act(async () => {});
    expect(updateLowPackageLessons).not.toHaveBeenCalled();
  });

  it("a second save waits for the first — they cannot land out of order", async () => {
    const field = await setup();
    type(field, "5");
    fireEvent.blur(field);
    await waitFor(() => expect(writes).toHaveLength(1));
    type(field, "7");
    fireEvent.blur(field);
    await act(async () => {});
    expect(writes).toHaveLength(1);
    await act(async () => writes[0].resolve({ error: null }));
    await waitFor(() => expect(writes.map((w) => w.n)).toEqual([5, 7]));
  });

  it("a failed save says so, and the same value can be retried", async () => {
    const field = await setup();
    type(field, "5");
    fireEvent.blur(field);
    await waitFor(() => expect(writes).toHaveLength(1));
    await act(async () => writes[0].resolve({ error: { message: "boom" } }));
    expect(await screen.findByText(/Couldn't save that setting/)).toBeTruthy();
    fireEvent.blur(field);
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1].n).toBe(5);
  });
});

describe("LowSettingsCard — a thrown save does not wedge the queue", () => {
  it("after a write rejects, the error shows and the next save still goes out", async () => {
    updateLowPackageLessons.mockImplementationOnce(() => Promise.reject(new Error("network")));
    const field = await setup();
    type(field, "5");
    fireEvent.blur(field);
    expect(await screen.findByText(/Couldn't save that setting/)).toBeTruthy();
    type(field, "6");
    fireEvent.blur(field);
    await waitFor(() => expect(writes.map((w) => w.n)).toEqual([6]));
  });
});

it("keeps both values blank until the business settings arrive", async () => {
  load.mockImplementationOnce(() => new Promise(() => {}));
  render(<Harness />);
  await waitFor(() => expect(load).toHaveBeenCalledWith("t1"));
  for (const input of screen.getAllByRole("textbox") as HTMLInputElement[]) {
    expect(input.disabled).toBe(true);
    expect(input.value).toBe("");
  }
  expect(screen.getAllByRole("textbox")).toHaveLength(2);
});

it.each([
  { data: null, error: null },
  { data: { low_package_lessons: 0, package_expiry_warning_days: null } },
  { data: { low_package_lessons: -1, package_expiry_warning_days: 7 } },
  { data: { low_package_lessons: 3, package_expiry_warning_days: 7 }, error: { message: "" } },
])("blocks both commits after a missing or failed settings read %j", async response => {
  load.mockResolvedValueOnce(response);
  const { result } = renderHook(() => useLowSettings());
  await act(async () => {});
  act(() => {
    result.current.setThreshold("8");
    result.current.setExpiryDays("9");
  });
  await act(async () => {
    result.current.commitThreshold();
    result.current.commitExpiryDays();
  });
  expect(writes).toHaveLength(0);
  expect(result.current.loaded).toBe(false);
  expect(result.current.loadError).toBeTruthy();
});

it.each(["business", "settings", "network"])("shows an error with help and a working retry for %s failure", async source => {
  if (source === "business") tenant.mockResolvedValueOnce(null);
  if (source === "settings") load.mockResolvedValueOnce({ data: null, error: { message: "Denied" } });
  if (source === "network") load.mockRejectedValueOnce(new Error("Offline"));
  render(<Harness />);
  await act(async () => {});
  expect(screen.getByRole("alert").textContent).toMatch(/could not load/i);
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "About renewal thresholds" }));
  expect(screen.getByText(/Families appear on Students/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByDisplayValue("3");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(writes).toHaveLength(0);
});

it("shows actual zero settings to View without wiring writes", async () => {
  load.mockResolvedValueOnce({ data: { low_package_lessons: 0, package_expiry_warning_days: 0 } });
  function View() {
    return <LowSettingsCard low={useLowSettings()} readOnly />;
  }
  render(<View />);
  await waitFor(() => expect(screen.getAllByDisplayValue("0")).toHaveLength(2));
  for (const input of screen.getAllByRole("textbox") as HTMLInputElement[]) {
    expect(input.disabled).toBe(true);
    type(input, "9");
    fireEvent.blur(input);
  }
  await act(async () => {});
  expect(writes).toHaveLength(0);
});
