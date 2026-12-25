import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ADMIN_AREAS, permissionsFromRows } from "@/lib/permissions";
import { NAV_SECTIONS, sectionsFor } from "@/lib/adminNav";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { NavContext } from "../NavContext";
import { SETTINGS_INDEX, SettingsNav } from "./SettingsNav";

const role = (...areas: string[]) => permissionsFromRows(areas.map((area) => ({ area, level: "view" })));

function open(pathname: string, perms = role(...ADMIN_AREAS)) {
  render(
    <NavContext.Provider value={{ pathname, sections: sectionsFor("t1", perms), counts: {} }}>
      <SettingsNav />
    </NavContext.Provider>
  );
}
const links = () => screen.queryAllByRole("link").map((a) => a.childNodes[0].textContent);
const find = (value: string) => fireEvent.change(screen.getByLabelText("Find a setting"), { target: { value } });

describe("SettingsNav", () => {
  it("knows every settings page", () => {
    expect(Object.keys(SETTINGS_INDEX).sort()).toEqual([...NAV_SECTIONS.find((s) => s.id === "settings")!.hrefs].sort());
  });

  it("lists each page once, with Admins and roles as one", () => {
    open("/levels");
    expect(links()).toEqual([
      "Setup checklist", "Business profile", "Admins and roles", "Class types", "Locations", "Levels and grades", "Update schedule", "Invoices and PayNow", "Packages for sale", "Missed lessons", "Coach pay rules", "Referral programme",
    ]);
  });

  it.each(["/admins", "/roles"])("marks Admins and roles as open at %s", (path) => {
    open(path);
    const current = screen.getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.textContent)).toEqual(["Admins and roles"]);
  });

  it("lists only what the role can open", () => {
    open("/locations", role("operations"));
    expect(links()).toEqual(["Setup checklist", "Class types", "Locations", "Levels and grades", "Update schedule"]);
  });

  it("stays off every other section", () => {
    open("/students");
    expect(screen.queryByLabelText("Find a setting")).toBeNull();
  });

  it("finds a setting by the words inside its page, and says which word", () => {
    open("/levels");
    find("rain");
    expect(links()).toEqual(["Coach pay rules"]);
    expect(screen.getByRole("link").textContent).toBe("Coach pay ruleshas rain");
    find("LOCATION");
    expect(links()).toEqual(["Locations"]);
    find("join code");
    expect(links()).toEqual(["Business profile"]);
    find("zzz");
    expect(screen.getByText("No setting matches.")).toBeTruthy();
  });
});
