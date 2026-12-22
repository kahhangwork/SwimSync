import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAllDrafts } from "@/lib/settingsDrafts";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  access: { userId: "u1", tenantId: "t1", perms: { levels: { wages: "edit" } } } as {
    userId: string; tenantId: string; perms: { levels: Record<string, string> };
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: (href: string) => h.push(href) }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => h.access }));

import { SettingsForm } from "./SettingsForm";
import { NumberField, SettingRow, Switch } from "./fields";
import { SETTINGS_SAVED, useSettingsForm, type SettingsSpec } from "./useSettingsForm";

type Pool = { heated: boolean; day: number | null; kind: string; value: number };
let db: Record<string, Pool>;
let load = vi.fn();
let save = vi.fn();

const spec: SettingsSpec<Pool> = {
  id: "pool",
  area: "wages",
  labels: { heated: "Heated", day: "Clean on day", kind: "Kind", value: "Value" },
  groups: [["heated"], ["day"], ["kind", "value"]],
  check: ({ day }) => (day === null || day < 1 ? "Enter a day from 1." : null),
  describe: (_key, value) => String(value),
  load: (...args) => load(...args),
  save: (...args) => save(...args),
};

function Page() {
  const form = useSettingsForm(spec);
  const v = form.values;
  return (
    <>
      <a href="/dashboard">Home</a>
      <SettingsForm form={form}>
        <SettingRow label="Heated">{(id) => <Switch id={id} checked={!!v?.heated} onChange={(x) => form.set("heated", x)} />}</SettingRow>
        <SettingRow label="Clean on day">{(id) => <NumberField id={id} value={v?.day ?? null} onChange={(x) => form.set("day", x)} />}</SettingRow>
        <SettingRow label="Value">{(id) => <NumberField id={id} value={v?.value ?? null} onChange={(x) => form.set("value", x ?? 0)} />}</SettingRow>
      </SettingsForm>
    </>
  );
}

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function open() {
  const view = render(<Page />);
  await flush();
  return view;
}
async function press(name: string, scope: { getByRole: typeof screen.getByRole } = screen) {
  fireEvent.click(scope.getByRole("button", { name }));
  await flush();
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const field = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
const writes = () => save.mock.calls.map(([tenant, patch]) => [tenant, patch]);
const bar = () => screen.queryByTestId("save-bar");

beforeEach(() => {
  sessionStorage.clear();
  h.push = vi.fn();
  h.access = { userId: "u1", tenantId: "t1", perms: { levels: { wages: "edit" } } };
  db = {
    t1: { heated: false, day: 5, kind: "percent", value: 10 },
    t2: { heated: false, day: 9, kind: "percent", value: 10 },
  };
  load = vi.fn(async (t: string) => ({ data: { ...db[t] }, error: null }));
  save = vi.fn(async (t: string, patch: Partial<Pool>) => {
    Object.assign(db[t], patch);
    return { data: { ...db[t] }, error: null, status: 200 };
  });
});

describe("saving", () => {
  it("offers nothing to save, and writes nothing, until something changes", async () => {
    await open();
    expect(bar()).toBeNull();
    type("Clean on day", "6");
    expect(bar()).not.toBeNull();
    type("Clean on day", "5");
    expect(bar()).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("writes only the setting that changed", async () => {
    await open();
    type("Clean on day", "6");
    await press("Save changes");
    expect(writes()).toEqual([["t1", { day: 6 }]]);
    expect(within(bar()!).getByRole("status").textContent).toBe("Saved");
  });

  it("writes settings that belong together in one go", async () => {
    await open();
    type("Value", "20");
    await press("Save changes");
    expect(writes()).toEqual([["t1", { kind: "percent", value: 20 }]]);
  });

  it("shows what the database holds afterwards", async () => {
    save.mockImplementation(async () => ({ data: { ...db.t1, day: 7 }, error: null, status: 200 }));
    await open();
    type("Clean on day", "6");
    await press("Save changes");
    expect(field("Clean on day")).toBe("7");
  });

  it("refuses a value that breaks a rule, without writing", async () => {
    await open();
    type("Clean on day", "");
    await press("Save changes");
    expect(screen.getByRole("alert").textContent).toBe("Enter a day from 1.");
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ["not allowed", { data: null, error: { message: "not allowed" }, status: 403 }],
    ["nothing was changed", { data: null, error: null, status: 200 }],
    ["the connection was lost", { data: null, error: { message: "" }, status: 0 }],
  ])("keeps the bar and names what was left out: %s", async (why, answer) => {
    save.mockImplementation(async (t: string, patch: Partial<Pool>) => {
      if ("day" in patch) return answer;
      Object.assign(db[t], patch);
      return { data: { ...db[t] }, error: null, status: 200 };
    });
    await open();
    type("Clean on day", "6");
    fireEvent.click(screen.getByRole("switch", { name: "Heated" }));
    await press("Save changes");
    expect(db.t1).toMatchObject({ heated: true, day: 5 });
    const alert = screen.getByRole("alert").textContent!;
    expect(alert).toContain("Clean on day");
    expect(alert).not.toContain("Heated");
    expect(alert).toContain(why);
    expect(field("Clean on day")).toBe("6");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeTruthy();
  });

  it("counts a save whose answer was lost, once the database shows it", async () => {
    save.mockImplementation(async (t: string, patch: Partial<Pool>) => {
      Object.assign(db[t], patch);
      return { data: null, error: { message: "" }, status: 0 };
    });
    await open();
    type("Clean on day", "6");
    await press("Save changes");
    expect(bar()!.textContent).toBe("Saved");
    expect(field("Clean on day")).toBe("6");
  });

  it.each([
    ["Discard", () => press("Discard")],
    ["typing the old value back", async () => { type("Clean on day", "5"); await flush(); }],
  ])("re-reads the database on %s when a save could not be confirmed", async (_how, undo) => {
    save.mockImplementation(async (t: string, patch: Partial<Pool>) => {
      Object.assign(db[t], patch);
      load.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
      return { data: null, error: { message: "" }, status: 0 };
    });
    await open();
    type("Clean on day", "6");
    await press("Save changes");
    expect(screen.getByRole("alert").textContent).toContain("Not confirmed: Clean on day");
    await undo();
    expect(field("Clean on day")).toBe("6");
  });

  it("treats a rejected save as not saved", async () => {
    save.mockRejectedValue(new Error("offline"));
    await open();
    type("Clean on day", "6");
    await press("Save changes");
    expect(screen.getByRole("alert").textContent).toContain("Not saved: Clean on day");
  });

  it("writes nothing when the saved settings can't be checked first", async () => {
    await open();
    type("Clean on day", "6");
    load.mockResolvedValue({ data: null, error: { message: "offline" } });
    await press("Save changes");
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/nothing was saved/i);
  });

  it("can't be changed by a role that can only view", async () => {
    h.access = { ...h.access, perms: { levels: { wages: "view" } } };
    await open();
    expect(screen.getByLabelText("Clean on day").closest("fieldset")!.disabled).toBe(true);
    type("Clean on day", "6");
    expect(bar()).toBeNull();
  });

  it("offers Retry when loading fails", async () => {
    load.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
    await open();
    expect(screen.queryByLabelText("Clean on day")).toBeNull();
    await press("Retry");
    expect(field("Clean on day")).toBe("5");
  });
});

describe("another admin saved first", () => {
  it("shows their value and asks, from a restored draft too", async () => {
    const first = await open();
    type("Clean on day", "6");
    first.unmount();
    db.t1.day = 20;
    await open();
    expect(field("Clean on day")).toBe("6");
    await press("Save changes");
    expect(save).not.toHaveBeenCalled();
    const ask = screen.getByText("Someone else changed this").closest("div.fixed") as HTMLElement;
    expect(ask.textContent).toContain("Saved now: 20");
    expect(ask.textContent).toContain("Yours: 6");
    await press("Save mine");
    expect(writes()).toEqual([["t1", { day: 6 }]]);
  });

  it("saves only over the value it checked, and asks if that moved in between", async () => {
    save.mockImplementationOnce(async (t: string) => {
      db[t].day = 20;
      return { data: null, error: { code: "PGRST116", message: "0 rows" }, status: 406 };
    });
    await open();
    type("Value", "20");
    await press("Save changes");
    expect(save.mock.calls[0]).toEqual(["t1", { kind: "percent", value: 20 }, { kind: "percent", value: 10 }]);
    await press("Discard");
    type("Clean on day", "6");
    save.mockImplementationOnce(async (t: string) => {
      db[t].day = 25;
      return { data: null, error: { code: "PGRST116", message: "0 rows" }, status: 406 };
    });
    await press("Save changes");
    expect(screen.getByText("Saved now: 25")).toBeTruthy();
    expect(db.t1.day).toBe(25);
  });

  it("asks about a second setting that moved while the first was saving", async () => {
    await open();
    fireEvent.click(screen.getByRole("switch", { name: "Heated" }));
    type("Clean on day", "6");
    const write = save;
    save = vi.fn(async (t: string, patch: Partial<Pool>, seen: Partial<Pool>) => {
      if ("heated" in patch) db[t].day = 20;
      if (Object.entries(seen).some(([k, v]) => db[t][k as keyof Pool] !== v)) {
        return { data: null, error: { code: "PGRST116", message: "0 rows" }, status: 406 };
      }
      return write(t, patch);
    });
    await press("Save changes");
    expect(db.t1).toMatchObject({ heated: true, day: 20 });
    expect(screen.getByText("Saved now: 20")).toBeTruthy();
    expect(screen.queryByText("Heated", { selector: "dt" })).toBeNull();
  });

  it("keeps theirs without writing, and still saves the rest", async () => {
    await open();
    type("Clean on day", "6");
    fireEvent.click(screen.getByRole("switch", { name: "Heated" }));
    db.t1.day = 20;
    await press("Save changes");
    await press("Keep what is saved");
    expect(writes()).toEqual([["t1", { heated: true }]]);
    expect(field("Clean on day")).toBe("20");
    expect(bar()!.textContent).toBe("Saved");
  });

  it("asks when a setting saved together with mine moved", async () => {
    await open();
    type("Value", "20");
    db.t1.kind = "amount";
    await press("Save changes");
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText("Saved now: amount")).toBeTruthy();
  });

  it("keeps the old value as my change once theirs is saved, instead of dropping it", async () => {
    const first = await open();
    type("Clean on day", "6");
    first.unmount();
    db.t1.day = 20;
    await open();
    type("Clean on day", "5");
    expect(field("Clean on day")).toBe("5");
    await press("Save changes");
    expect(screen.getByText("Yours: 5")).toBeTruthy();
    type("Clean on day", "20");
    expect(bar()).toBeNull();
  });

  it("doesn't ask about a setting I never touched", async () => {
    await open();
    type("Clean on day", "6");
    db.t1.heated = true;
    await press("Save changes");
    expect(writes()).toEqual([["t1", { day: 6 }]]);
    expect(screen.queryByText("Someone else changed this")).toBeNull();
  });
});

describe("leaving with unsaved changes", () => {
  const leave = async () => {
    const went = fireEvent.click(screen.getByRole("link", { name: "Home" }));
    await flush();
    return went;
  };
  const ask = () => screen.queryByText("Save your changes?");

  it("lets you go when nothing changed", async () => {
    await open();
    screen.getByRole("link", { name: "Home" }).addEventListener("click", (e) => e.preventDefault());
    await leave();
    expect(ask()).toBeNull();
  });

  it("Stay keeps the page and the changes", async () => {
    await open();
    type("Clean on day", "6");
    expect(await leave()).toBe(false);
    await press("Stay");
    expect(ask()).toBeNull();
    expect(h.push).not.toHaveBeenCalled();
    expect(field("Clean on day")).toBe("6");
  });

  it("Discard goes without saving, and forgets the changes", async () => {
    const view = await open();
    type("Clean on day", "6");
    await leave();
    await press("Discard", within(ask()!.closest("div.fixed") as HTMLElement));
    expect(h.push).toHaveBeenCalledWith("/dashboard");
    expect(save).not.toHaveBeenCalled();
    view.unmount();
    await open();
    expect(field("Clean on day")).toBe("5");
  });

  it("stops asking once a save already under way has finished", async () => {
    let finish = () => {};
    save = vi.fn((t: string, patch: Partial<Pool>) => new Promise((resolve) => {
      finish = () => resolve({ data: { ...db[t], ...patch }, error: null, status: 200 });
    }));
    await open();
    type("Clean on day", "6");
    await press("Save changes");
    await leave();
    expect(ask()).not.toBeNull();
    finish();
    await flush();
    expect(ask()).toBeNull();
  });

  it("Save goes only once the save worked", async () => {
    await open();
    type("Clean on day", "6");
    save.mockResolvedValueOnce({ data: null, error: { message: "not allowed" }, status: 403 });
    await leave();
    await press("Save");
    expect(h.push).not.toHaveBeenCalled();
    await leave();
    await press("Save");
    expect(db.t1.day).toBe(6);
    expect(h.push).toHaveBeenCalledWith("/dashboard");
  });
});

describe("coming back with the browser's Back button", () => {
  it("shows the unsaved values again, with the bar", async () => {
    const first = await open();
    type("Clean on day", "6");
    first.unmount();
    await open();
    expect(field("Clean on day")).toBe("6");
    expect(bar()!.textContent).toContain("Unsaved changes");
  });

  it("never shows one school's values in another, or one person's to another", async () => {
    const first = await open();
    type("Clean on day", "6");
    first.unmount();
    h.access = { ...h.access, tenantId: "t2" };
    const second = await open();
    expect(field("Clean on day")).toBe("9");
    expect(bar()).toBeNull();
    second.unmount();
    h.access = { ...h.access, userId: "u2", tenantId: "t1" };
    await open();
    expect(field("Clean on day")).toBe("5");
  });

  it("a save that finishes late leaves newer unsaved values, and a sign-out, alone", async () => {
    let finish = () => {};
    save.mockImplementation((t: string, patch: Partial<Pool>) => new Promise((resolve) => {
      finish = () => {
        Object.assign(db[t], patch);
        resolve({ data: { ...db[t] }, error: null, status: 200 });
      };
    }));
    const first = await open();
    type("Clean on day", "6");
    await press("Save changes");
    first.unmount();
    const second = await open();
    type("Clean on day", "7");
    finish();
    await flush();
    second.unmount();
    const third = await open();
    expect(field("Clean on day")).toBe("7");
    save.mockImplementation(async () => {
      clearAllDrafts();
      return { data: null, error: { message: "signed out" }, status: 401 };
    });
    await press("Save changes");
    await press("Save mine");
    expect(screen.getByRole("alert").textContent).toContain("signed out");
    third.unmount();
    expect(sessionStorage.length).toBe(0);
  });

  it("forgets them once you sign out", async () => {
    const first = await open();
    type("Clean on day", "6");
    first.unmount();
    clearAllDrafts();
    await open();
    expect(field("Clean on day")).toBe("5");
  });
});

describe("a number that is only half typed", () => {
  const half = (label: string) => {
    const input = screen.getByLabelText(label) as HTMLInputElement;
    Object.defineProperty(input, "validity", { configurable: true, value: { badInput: true } });
    fireEvent.input(input, { target: { value: "" } });
  };

  it("is refused when the field was empty before", async () => {
    db.t1.day = null;
    await open();
    half("Clean on day");
    await press("Save changes");
    expect(screen.getByRole("alert").textContent).toBe("Clean on day is not a number yet.");
  });

  it("is refused, not saved as blank", async () => {
    await open();
    half("Clean on day");
    await press("Save changes");
    expect(screen.getByRole("alert").textContent).toBe("Clean on day is not a number yet.");
    expect(save).not.toHaveBeenCalled();
  });

  it("is still refused when you come back, with the rest of your changes", async () => {
    const view = await open();
    type("Value", "20");
    half("Clean on day");
    view.unmount();
    await open();
    expect([field("Value"), field("Clean on day")]).toEqual(["20", ""]);
    await press("Save changes");
    expect(screen.getByRole("alert").textContent).toBe("Clean on day is not a number yet.");
    type("Clean on day", "6");
    await press("Save changes");
    expect(writes()).toEqual([["t1", { kind: "percent", value: 20 }], ["t1", { day: 6 }]]);
  });
});

describe("a page whose settings need different permissions", () => {
  const mixed: SettingsSpec<Pool> = { ...spec, areaOf: (key) => (key === "day" ? "pricing" : "wages") };
  function Mixed() {
    const form = useSettingsForm(mixed);
    return (
      <SettingsForm form={form}>
        <button type="button" onClick={() => form.set("day", 6)}>Set day</button>
        <button type="button" onClick={() => form.set("heated", true)}>Set heated</button>
        <p>{`day ${form.canEditKey("day")}, heated ${form.canEditKey("heated")}`}</p>
      </SettingsForm>
    );
  }

  it("changes only what the role can edit", async () => {
    h.access.perms = { levels: { wages: "view", pricing: "edit" } };
    render(<Mixed />);
    await flush();
    expect(screen.getByText("day true, heated false")).toBeTruthy();
    await press("Set heated");
    expect(bar()).toBeNull();
    await press("Set day");
    await press("Save changes");
    expect(writes()).toEqual([["t1", { day: 6 }]]);
  });

  it("drops a kept change the role can no longer make", async () => {
    h.access.perms = { levels: { wages: "edit", pricing: "edit" } };
    const view = render(<Mixed />);
    await flush();
    await press("Set day");
    view.unmount();
    h.access.perms = { levels: { wages: "edit", pricing: "view" } };
    render(<Mixed />);
    await flush();
    expect(bar()).toBeNull();
  });
});

describe("telling the menu to read the name again", () => {
  let heard = vi.fn();
  beforeEach(() => {
    const listener = vi.fn();
    heard = listener;
    window.addEventListener(SETTINGS_SAVED, listener);
    return () => window.removeEventListener(SETTINGS_SAVED, listener);
  });

  it("happens when a save's answer was lost, and again once the page could check", async () => {
    await open();
    save.mockResolvedValue({ data: null, error: null, status: 0 });
    load.mockResolvedValueOnce({ data: { ...db.t1 }, error: null }).mockResolvedValue({ data: null, error: { message: "offline" } });
    type("Clean on day", "6");
    await press("Save changes");
    expect(screen.getByRole("alert").textContent).toContain("Not confirmed");
    expect(heard).toHaveBeenCalledTimes(1);
    await press("Discard");
    expect(heard).toHaveBeenCalledTimes(1);
    load.mockResolvedValue({ data: { ...db.t1 }, error: null });
    await press("Retry");
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("happens once for an ordinary save, and never for a refused one", async () => {
    await open();
    type("Clean on day", "0");
    await press("Save changes");
    expect(heard).not.toHaveBeenCalled();
    type("Clean on day", "6");
    await press("Save changes");
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
