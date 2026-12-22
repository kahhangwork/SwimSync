import { beforeEach, expect, it } from "vitest";
import { readDraft, replaceDraft, writeDraft } from "./settingsDrafts";

const owner = { userId: "u1", tenantId: "t1" };

beforeEach(() => sessionStorage.clear());

it("a finished save clears the draft it saved, not a newer half-typed one", () => {
  writeDraft(owner, "pool", { day: null });
  replaceDraft(owner, "pool", { day: null }, null);
  expect(readDraft(owner, "pool")).toBeNull();
  writeDraft(owner, "pool", { day: NaN });
  replaceDraft(owner, "pool", { day: null }, null);
  expect(readDraft(owner, "pool")).toEqual({ day: NaN });
});
