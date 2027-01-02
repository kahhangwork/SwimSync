import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fetchAndAnnounce, onCountChange } from "./countChanges";

let network = vi.fn<typeof fetch>();
let heard = vi.fn<() => void>();
let stop = () => {};
const client = createClient("https://local.test", "key", { global: { fetch: fetchAndAnnounce } });

beforeEach(() => {
  network = vi.fn<typeof fetch>(async () => new Response("[]", { status: 200 }));
  heard = vi.fn();
  vi.stubGlobal("fetch", network);
  stop = onCountChange(heard);
});

afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

it.each([
  ["approving a parent request", () => client.rpc("approve_student_claim", { p_claim_id: "c1" })],
  ["adding a child to a class", () => client.rpc("set_enrolment_start", {})],
  ["a family leaving with its children", () => client.rpc("set_parent_tenant_active", {})],
  ["merging two records of one child", () => client.rpc("student_merge_contact", {})],
  ["unlinking a parent", () => client.rpc("unlink_parent_from_student", {})],
  ["paying old lessons from a package", () => client.rpc("draw_previewed_lessons", {})],
  ["choosing individual payment", () => client.rpc("confirm_individual_payment", {})],
  ["checking the holiday year", () => client.rpc("confirm_holiday_year", {})],
  ["changing a package", () => client.from("parent_packages").update({ status: "cancelled" }).eq("id", 1)],
  ["editing holiday dates", () => client.from("tenant_public_holidays").delete().eq("id", 1)],
  ["saving marks", () => client.from("attendance").upsert([{ id: 1 }], { onConflict: "id" })],
  ["changing a class's end time", () => client.from("classes").update({ end_time: "10:00" }).eq("id", 1)],
  ["settling a lesson outside the app", () => client.from("student_settlements").insert({ id: 1 })],
])("says so after %s", async (_, save) => {
  await save();
  expect(network).toHaveBeenCalledOnce();
  expect(heard).toHaveBeenCalledOnce();
});

it.each([
  ["reading marks", () => client.from("attendance").select("id").eq("id", 1)],
  ["counting marks", () => client.from("attendance").select("id", { count: "exact", head: true })],
  ["loading a table", () => client.rpc("unassigned_table", {})],
  ["saving something no badge counts", () => client.from("locations").update({ name: "Pool" }).eq("id", 1)],
])("stays quiet after %s", async (_, ask) => {
  await ask();
  expect(network).toHaveBeenCalledOnce();
  expect(heard).not.toHaveBeenCalled();
});

it("stays quiet when the database refuses the save, and the page still gets the refusal", async () => {
  network.mockResolvedValue(new Response(JSON.stringify({ message: "Refused" }), { status: 403 }));
  const { error } = await client.rpc("approve_student_claim", { p_claim_id: "c1" });
  expect(error?.message).toBe("Refused");
  expect(heard).not.toHaveBeenCalled();
});

it("hands back the very answer the network gave", async () => {
  const answer = new Response("[]");
  network.mockResolvedValue(answer);
  const init = { method: "POST", body: "{}" };
  expect(await fetchAndAnnounce("https://local.test/rest/v1/rpc/book_trial", init)).toBe(answer);
  expect(network).toHaveBeenCalledWith("https://local.test/rest/v1/rpc/book_trial", init);
});

it("is quiet once nobody listens", async () => {
  stop();
  await client.rpc("approve_student_claim", {});
  expect(heard).not.toHaveBeenCalled();
});

it("listens on the panel's own database connection", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://local.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "key");
  const { supabase } = await import("./supabase");
  await supabase.rpc("decline_student_claim", { p_claim_id: "c1" });
  vi.unstubAllEnvs();
  expect(heard).toHaveBeenCalledOnce();
});

it("announces a confirmed billing change but leaves a preview quiet", async () => {
  await client.rpc("review_lesson_change", { p_action: "restore" });
  expect(heard).not.toHaveBeenCalled();
  network.mockResolvedValueOnce(new Response('{"confirmed":true}'));
  await client.rpc("review_lesson_change", { p_action: "restore", p_seen: "reviewed" });
  expect(heard).toHaveBeenCalledOnce();
});
