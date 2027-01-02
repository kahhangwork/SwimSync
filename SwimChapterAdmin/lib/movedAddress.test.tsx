import { render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";
import { beforeEach, expect, it } from "vitest";
import { MovedNote } from "@/components/MovedNote";
import { config, middleware } from "@/middleware";

const TOKEN = "0123456789abcdef0123456789abcdef";
const NEW = "https://admin.swimchapter.com/login#moved";
const visit = (host: string, path: string) =>
  middleware(new NextRequest(`https://${host}${path}`, { headers: { host } })).headers.get("Location");

beforeEach(() => window.history.replaceState(null, "", "/login"));

it("sends every ordinary page on the old address to the new sign-in page", () => {
  for (const path of ["/", "/login", "/invoices", "/settings/invoices", "/accept-invites"]) {
    expect(visit("admin.swimsync.sg", path)).toBe(NEW);
  }
});

it("keeps the forgotten password page, marked so the browser adds no sign-in token to it", () => {
  expect(visit("admin.swimsync.sg", `/forgot-password?token=${TOKEN}`)).toBe("https://admin.swimchapter.com/forgot-password#moved");
});

it("never passes on a query", () => {
  expect(visit("admin.swimsync.sg", `/login?token=${TOKEN}`)).toBe(NEW);
});

it("leaves invitation and password links, and every other address, alone", () => {
  for (const path of [`/accept-invite?x=${TOKEN}`, "/reset-password", "/reset-password/"]) {
    expect(visit("admin.swimsync.sg", path)).toBeNull();
  }
  for (const host of ["admin.swimchapter.com", "localhost:3000", "admin.swimsync.sg.example.com"]) {
    expect(visit(host, "/login")).toBeNull();
  }
});

it("never runs for the version label, the page's own files or the build's ID", () => {
  const runs = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);
  expect(["/api/version", "/_next/static/a.js", "/build.txt", "/icon.png"].filter(runs)).toEqual([]);
  expect(["/", "/login", "/invoices"].filter(runs)).toHaveLength(3);
});

it("says we moved, and clears the mark so the bookmark is clean", () => {
  window.history.replaceState({ kept: true }, "", "/login#moved");
  render(<MovedNote />);
  expect(screen.getByRole("status").textContent).toBe("We've moved to SwimChapter. Please update your bookmark.");
  expect([window.location.pathname + window.location.hash, window.history.state]).toEqual(["/login", { kept: true }]);
});

it("says nothing on any other visit", () => {
  render(<MovedNote />);
  expect(screen.queryByRole("status")).toBeNull();
});
