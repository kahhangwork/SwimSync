import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { ClassToolbar } from "./ClassToolbar";
import { useClassList } from "../domain/useClassList";

type Props = ComponentProps<typeof ClassToolbar>;

const { read, choices } = vi.hoisted(() => ({ read: vi.fn(), choices: vi.fn() }));
vi.mock("../dao/classes.repo", () => ({ fetchClassPage: read, fetchClassChoices: choices }));

async function setup(over: Partial<Props> = {}, count = 2) {
  const page = { total: 0, scopeTotal: 3, rows: [], revision: "a".repeat(64), offset: 0,
    summary: { active: 3, retired: 7 } };
  read.mockResolvedValue(page);
  const locations = Array.from({ length: count }, (_, i) => ({ value: String(i), label: "Pool " + i }));
  choices.mockImplementation(async ({ offset, limit }) => ({
    ...page, total: count, offset, scopeTotal: count, rows: locations.slice(offset, offset + limit),
  }));
  function Toolbar() {
    const model = useClassList();
    return <ClassToolbar model={model} retireError={null} retireFor={null} {...over} />;
  }
  render(<Toolbar />);
  await screen.findByText("7");
}

it("passes a literal search, selected location and retirement scope to the server", async () => {
  await setup({}, 1001);
  await screen.findByText("Pool 1000");
  fireEvent.change(screen.getByLabelText("Location"), { target: { value: "1000" } });
  await waitFor(() => expect(read.mock.lastCall?.[0].filters).toEqual({ location_name: ["1000"] }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Show retired classes/ }));
  fireEvent.change(screen.getByPlaceholderText("Search by class name or coach..."), { target: { value: "%_" } });
  await waitFor(() => expect(read.mock.lastCall).toEqual([expect.objectContaining({
    search: "%_", filters: { location_name: ["1000"] },
  }), true]));
});

it("keeps the retired total while a search is pending and hides it after a server error", async () => {
  await setup();
  let rejectSearch!: (error: Error) => void;
  read.mockImplementationOnce(() => new Promise((_, reject) => { rejectSearch = reject; }));
  fireEvent.change(screen.getByPlaceholderText("Search by class name or coach..."), { target: { value: "Monday" } });
  await waitFor(() => expect(read.mock.lastCall?.[0].search).toBe("Monday"));
  expect(screen.getByText("7")).toBeTruthy();
  await act(async () => rejectSearch(new Error("offline")));
  expect(screen.queryByText("7")).toBeNull();
});

describe("ClassToolbar — the top-level restore banner", () => {
  it("shows the error when no retire modal is open", async () => {
    await setup({ retireError: "Could not restore: network", retireFor: null });
    expect(screen.getByText("Could not restore: network")).toBeTruthy();
  });

  it("stays hidden while a retire modal is open, where the retire refusal renders instead", async () => {
    await setup({ retireError: "This class has unbilled lessons", retireFor: { id: "c1" } });
    expect(screen.queryByText("This class has unbilled lessons")).toBeNull();
  });
});
