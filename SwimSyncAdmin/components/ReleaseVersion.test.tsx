import { afterEach, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ReleaseVersion } from "./ReleaseVersion";

afterEach(() => vi.unstubAllGlobals());

it("refreshes live status without changing the loaded build", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ version: "v1.0.2" }))
    .mockResolvedValueOnce(Response.json({ version: "v1.1.0" }))
    .mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetch);
  render(<ReleaseVersion build="abc12345" />);
  await screen.findByText(/Live v1.0.2/);
  fireEvent.focus(window);
  await screen.findByText(/Live v1.1.0/);
  fireEvent.focus(window);
  await screen.findByText(/Live unavailable/);
  expect(screen.getByText(/Build abc12345/)).toBeTruthy();
});
