import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { client, who } = vi.hoisted(() => ({
  client: { from: vi.fn(), storage: { from: vi.fn() } },
  who: { tenantId: "t1", level: "edit" },
}));
vi.mock("@/lib/supabase", () => ({ supabase: client }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ tenantId: who.tenantId, perms: { levels: { profile: who.level } } }),
}));

import { useLogo } from "../domain/useLogo";
import { LogoCard } from "./LogoCard";

type Reply = { data: unknown; error: { message: string } | null };
const refused = (message: string): Reply => ({ data: null, error: { message } });

let saved: Record<string, string | null>;
let calls: string[];
const bucket = { upload: vi.fn(), remove: vi.fn(), getPublicUrl: (path: string) => ({ data: { publicUrl: `https://files.test/${path}` } }) };
const read = vi.fn();
const save = vi.fn();

function tenants() {
  let patch: { logo_url: string | null } | null = null;
  let id = "";
  const query = {
    select: () => query,
    update: (next: { logo_url: string | null }) => { patch = next; return query; },
    eq: (_column: string, value: string) => { id = value; return query; },
    single: () => (patch ? save(id, patch.logo_url) : read(id)),
  };
  return query;
}

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(who, { tenantId: "t1", level: "edit" });
  saved = { t1: null, t2: "https://files.test/t2/logo?t=9" };
  calls = [];
  client.from.mockImplementation(tenants);
  client.storage.from.mockReturnValue(bucket);
  read.mockImplementation(async (id: string) => ({ data: { logo_url: saved[id] }, error: null }));
  save.mockImplementation(async (id: string, url: string | null) => {
    calls.push(url ? "save" : "clear");
    saved[id] = url;
    return { data: { logo_url: url }, error: null };
  });
  bucket.upload.mockImplementation(async () => { calls.push("upload"); return { data: { path: "" }, error: null }; });
  bucket.remove.mockImplementation(async () => { calls.push("delete file"); return { data: [], error: null }; });
});

const Card = () => <LogoCard {...useLogo()} />;
const button = (name: string) => screen.getByRole("button", { name });
const shown = () => screen.queryByAltText("Your logo")?.getAttribute("src") ?? null;
const problem = () => screen.getByRole("alert").textContent;
const png = (size = 10, type = "image/png") => new File([new Uint8Array(size)], "logo", { type });
const choose = (file: File) => act(async () => { fireEvent.change(screen.getByLabelText("Logo file"), { target: { files: [file] } }); });
const press = (name: string) => act(async () => { fireEvent.click(button(name)); });

async function open(url: string | null = null) {
  saved.t1 = url;
  const view = render(<Card />);
  await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
  return view;
}

function held() {
  let settle!: (reply: Reply) => void;
  const promise = new Promise<Reply>((ok) => { settle = ok; });
  return { promise, settle };
}

it("uploads to the school's own place, then saves and shows a fresh address", async () => {
  await open();
  screen.getByText("No logo");
  expect(screen.queryByRole("button", { name: "Remove logo" })).toBeNull();
  screen.getByText("PNG or JPG, up to 1 MB. Shown on invoice, package and credit note emails as soon as you upload it.");
  const file = png(1048576);
  await choose(file);
  expect(client.storage.from).toHaveBeenCalledWith("tenant-logos");
  expect(bucket.upload.mock.calls).toEqual([["t1/logo", file, { upsert: true, contentType: "image/png" }]]);
  expect(calls).toEqual(["upload", "save"]);
  expect(saved.t1).toMatch(/^https:\/\/files\.test\/t1\/logo\?t=\d+$/);
  expect(shown()).toBe(saved.t1);
  button("Replace logo");
  button("Remove logo");
});

it.each([
  ["an SVG", png(10, "image/svg+xml"), "Choose a PNG or JPG picture."],
  ["a picture over 1 MB", png(1048577, "image/jpeg"), "This picture is over 1 MB. Choose a smaller one."],
])("refuses %s before sending it", async (_what, file, words) => {
  await open();
  await choose(file);
  expect(problem()).toBe(words);
  expect(calls).toEqual([]);
});

it.each([
  ["refuses", async () => refused("mime type not supported"), "Could not upload the logo: mime type not supported"],
  ["never answers", () => Promise.reject(new Error("offline")), "Could not upload the logo: the connection was lost"],
])("says why when the storage %s, and keeps the logo as it was", async (_how, reply, words) => {
  await open("https://files.test/t1/logo?t=1");
  bucket.upload.mockImplementation(reply);
  await choose(png());
  expect(problem()).toBe(words);
  expect([shown(), calls]).toEqual(["https://files.test/t1/logo?t=1", []]);
  button("Replace logo");
});

it("says an uploaded logo is not shown when the save fails, and tries only the save again", async () => {
  await open();
  save.mockResolvedValueOnce(refused("not allowed"));
  await choose(png());
  expect(problem()).toBe("The logo was uploaded but not saved: not allowed Try again");
  expect(shown()).toBeNull();
  await press("Try again");
  expect(calls).toEqual(["upload", "save"]);
  expect(shown()).toBe(saved.t1);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("counts a save whose reply was lost as saved when the school has it", async () => {
  await open();
  save.mockImplementationOnce(async (id: string, url: string) => { saved[id] = url; throw new Error("offline"); });
  await choose(png());
  expect(shown()).toBe(saved.t1);
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each([
  ["works", async () => { calls.push("delete file"); return { data: [], error: null }; }],
  ["is refused", async () => { calls.push("delete file"); return refused("no"); }],
  ["never answers", () => { calls.push("delete file"); return Promise.reject(new Error("offline")); }],
])("clears the address first, and counts as removed when deleting the file %s", async (_how, reply) => {
  await open("https://files.test/t1/logo?t=1");
  bucket.remove.mockImplementation(reply);
  await press("Remove logo");
  expect(calls).toEqual(["clear", "delete file"]);
  expect(bucket.remove).toHaveBeenCalledWith(["t1/logo"]);
  screen.getByText("No logo");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps the logo and its file when the address could not be cleared", async () => {
  await open("https://files.test/t1/logo?t=1");
  save.mockResolvedValue(refused("not allowed"));
  await press("Remove logo");
  expect(problem()).toBe("Could not remove the logo, so emails may still show it: not allowed");
  expect(bucket.remove).not.toHaveBeenCalled();
  expect(shown()).toBe("https://files.test/t1/logo?t=1");
});

it("sends one upload for two quick choices and locks the buttons meanwhile", async () => {
  await open("https://files.test/t1/logo?t=1");
  const { promise, settle } = held();
  bucket.upload.mockReturnValue(promise);
  await act(async () => {
    const input = screen.getByLabelText("Logo file");
    fireEvent.change(input, { target: { files: [png()] } });
    fireEvent.change(input, { target: { files: [png()] } });
  });
  expect(bucket.upload).toHaveBeenCalledTimes(1);
  expect([button("Uploading…"), button("Remove logo")].map((b) => (b as HTMLButtonElement).disabled)).toEqual([true, true]);
  await act(async () => settle({ data: {}, error: null }));
  expect(button("Replace logo")).toHaveProperty("disabled", false);
});

it("never shows a slow upload on another school", async () => {
  const view = await open();
  const { promise, settle } = held();
  bucket.upload.mockReturnValue(promise);
  await choose(png());
  who.tenantId = "t2";
  view.rerender(<Card />);
  await waitFor(() => expect(shown()).toBe(saved.t2));
  await act(async () => settle({ data: {}, error: null }));
  expect(shown()).toBe("https://files.test/t2/logo?t=9");
  expect(saved.t1).toMatch(/t1\/logo/);
  button("Replace logo");
});

it("shows the logo without buttons to someone who only views", async () => {
  who.level = "view";
  await open("https://files.test/t1/logo?t=1");
  expect(shown()).toBe("https://files.test/t1/logo?t=1");
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryByLabelText("Logo file")).toBeNull();
});

it("offers Retry, and no upload, when the logo can't be read", async () => {
  read.mockResolvedValueOnce(refused("offline"));
  await open("https://files.test/t1/logo?t=1");
  expect(problem()).toBe("Could not load the logo. Retry");
  expect(screen.queryByLabelText("Logo file")).toBeNull();
  await press("Retry");
  expect(shown()).toBe("https://files.test/t1/logo?t=1");
});
