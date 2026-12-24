import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

function createRepo() {
  return {
    fetchLevelPage: vi.fn().mockResolvedValue(page),
    fetchLevelChoices: vi.fn(),
    insertSkill: vi.fn(),
    deleteSkill: vi.fn(),
    saveSkillOrder: vi.fn(),
    deleteLevel: vi.fn(),
    loadGradeScale: vi.fn().mockResolvedValue({ data: [] }),
    getAuthUser: vi.fn().mockResolvedValue({ data: { user: null } }),
    profileTenant: vi.fn().mockResolvedValue({ data: null, error: { message: "400" } }),
    insertLevel: vi.fn().mockResolvedValue({ error: { code: "23502", message: "null tenant_id" } }),
    insertGrade: vi.fn().mockResolvedValue({ error: { code: "23502", message: "null tenant_id" } }),
    updateLevel: vi.fn(),
  };
}

let repo: ReturnType<typeof createRepo>;
vi.mock("../dao/levels.repo", () => ({
  fetchLevelPage: (...args: unknown[]) => repo.fetchLevelPage(...args),
  fetchLevelChoices: (...args: unknown[]) => repo.fetchLevelChoices(...args),
  insertSkill: (...args: unknown[]) => repo.insertSkill(...args),
  deleteSkill: (...args: unknown[]) => repo.deleteSkill(...args),
  saveSkillOrder: (...args: unknown[]) => repo.saveSkillOrder(...args),
  deleteLevel: (...args: unknown[]) => repo.deleteLevel(...args),
  loadGradeScale: (...args: unknown[]) => repo.loadGradeScale(...args),
  getAuthUser: (...args: unknown[]) => repo.getAuthUser(...args),
  profileTenant: (...args: unknown[]) => repo.profileTenant(...args),
  insertLevel: (...args: unknown[]) => repo.insertLevel(...args),
  insertGrade: (...args: unknown[]) => repo.insertGrade(...args),
  updateLevel: (...args: unknown[]) => repo.updateLevel(...args),
}));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useLevels test reached the real supabase client");
});

import { useLevels } from "./useLevels";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";

const rows = ["Wave", "Bubble"].map((label, i) => ({
  id: String(i), label, sort_order: 2 - i, note: null, student_count: 1, inactive_count: 0, skills: [],
}));
const page = { rows, offset: 0, total: 2, scopeTotal: 80, revision: "a".repeat(64), summary: { nextOrder: 94 } };

beforeEach(() => {
  repo = createRepo();
});

async function mounted() {
  const h = renderHook(() => useLevels());
  await waitFor(() => expect(h.result.current.list.pending).toBe(false));
  return h;
}

describe("useLevels with no business", () => {
  it("creating a level sends nothing and says the account has no business", async () => {
    const { result } = await mounted();
    act(() => result.current.openCreate());
    act(() => result.current.setLabel("Seahorse"));
    await act(async () => {
      await result.current.save();
    });
    expect(repo.insertLevel).not.toHaveBeenCalled();
    expect(result.current.error).toBe(NO_TENANT_MESSAGE);
    expect(result.current.busy).toBe(false);
  });

  it("adding a grade sends nothing and says the account has no business", async () => {
    const { result } = await mounted();
    act(() => result.current.setNewGrade("Mastered"));
    await act(async () => {
      await result.current.addGrade();
    });
    expect(repo.insertGrade).not.toHaveBeenCalled();
    expect(result.current.scaleError).toBe(NO_TENANT_MESSAGE);
    expect(result.current.scaleBusy).toBe(false);
  });
});

it("requests ladder order, preserves server order and creates at the business-wide next order", async () => {
  const { result } = await mounted();
  expect(repo.fetchLevelPage.mock.lastCall?.[0]).toMatchObject({
    sort: { key: "sort_order", dir: "asc" }, offset: 0, limit: 50, searchField: "all", filters: {},
  });
  expect(result.current.visible).toEqual(rows);
  expect(result.current.levels).toEqual(rows);
  act(() => result.current.openCreate());
  expect(result.current.sortOrder).toBe("94");
  act(() => result.current.setLabel("  Float  "));
  repo.getAuthUser.mockResolvedValue({ data: { user: { id: "user" } } });
  repo.profileTenant.mockResolvedValue({ data: { tenant_id: "business" } });
  repo.insertLevel.mockResolvedValue({ error: null });
  await act(async () => { await result.current.save(); });
  expect(repo.insertLevel).toHaveBeenCalledWith({ label: "Float", sort_order: 94, note: null, tenant_id: "business" });
  expect(repo.fetchLevelPage).toHaveBeenCalledTimes(2);
});

it("blocks creation while reloading a previously valid summary and after failure", async () => {
  const { result } = await mounted();
  let fail!: (reason: Error) => void;
  repo.fetchLevelPage.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  act(() => result.current.list.reload());
  act(() => result.current.openCreate());
  expect(result.current.creating).toBe(false);
  await act(async () => { fail(new Error("offline")); });
  expect(result.current.list.error).toBeTruthy();
  act(() => result.current.openCreate());
  expect(result.current.creating).toBe(false);
});

it("keeps a failed skill draft and its error on the original level only", async () => {
  const { result } = await mounted();
  act(() => result.current.setExpanded(rows[0].id));
  act(() => result.current.setNewSkill(" Kick "));
  repo.insertSkill.mockResolvedValueOnce({ error: { code: "23505" } });
  await act(async () => { await result.current.addSkill(rows[0]); });
  expect(repo.insertSkill).toHaveBeenCalledWith({ level_id: rows[0].id, label: "Kick", sort_order: 1 });
  expect(result.current.skillError).toMatch(/Kick/);
  act(() => result.current.setExpanded(rows[1].id));
  expect(result.current.newSkill).toBe("");
  expect(result.current.skillError).toBeNull();
});

async function pendingSkill() {
  const { result } = await mounted();
  act(() => result.current.setExpanded(rows[0].id));
  act(() => result.current.setNewSkill("Kick"));
  let finish!: (response: { error: { code: string } | null }) => void;
  repo.insertSkill.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  let pending!: Promise<void>;
  act(() => { pending = result.current.addSkill(rows[0]); });
  expect(result.current.skillBusy).toBe(true);
  return { result, finish, pending };
}

it("preserves later typing on the same level when a skill saves", async () => {
  const { result, finish, pending } = await pendingSkill();
  act(() => result.current.setNewSkill("Glide"));
  await act(async () => {
    finish({ error: null });
    await pending;
  });
  expect(result.current.newSkill).toBe("Glide");
  expect(result.current.skillBusy).toBe(false);
  expect(repo.fetchLevelPage).toHaveBeenCalledTimes(2);
});

it("keeps the new level's draft free of a late failure from the previous level", async () => {
  const { result, finish, pending } = await pendingSkill();
  act(() => result.current.setExpanded(rows[1].id));
  act(() => result.current.setNewSkill("Float"));
  await act(async () => {
    finish({ error: { code: "23505" } });
    await pending;
  });
  expect(result.current.expanded).toBe(rows[1].id);
  expect(result.current.newSkill).toBe("Float");
  expect(result.current.skillError).toBeNull();
  expect(result.current.skillBusy).toBe(false);
});

it("names the failed skill while keeping later typing on the same level", async () => {
  const { result, finish, pending } = await pendingSkill();
  act(() => result.current.setNewSkill("Glide"));
  await act(async () => {
    finish({ error: { code: "XX000" } });
    await pending;
  });
  expect(result.current.newSkill).toBe("Glide");
  expect(result.current.skillError).toMatch(/Kick/);
});

it.each([false, true])("keeps a delayed skill removal error on its own level when switched=%s", async switched => {
  const skill = { id: "s", label: "Kick", sort_order: 1 };
  repo.fetchLevelPage.mockResolvedValueOnce({ ...page, rows: [{ ...rows[0], skills: [skill] }, rows[1]] });
  const { result } = await mounted();
  act(() => result.current.setExpanded(rows[0].id));
  let finish!: (response: { error: { code: string } }) => void;
  repo.deleteSkill.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  let pending!: Promise<void>;
  act(() => { pending = result.current.removeSkill(skill); });
  expect(result.current.skillBusy).toBe(true);
  if (switched) act(() => result.current.setExpanded(rows[1].id));
  act(() => result.current.setNewSkill("Float"));
  await act(async () => {
    finish({ error: { code: "23503" } });
    await pending;
  });
  expect(result.current.newSkill).toBe("Float");
  if (switched) expect(result.current.skillError).toBeNull();
  else expect(result.current.skillError).toMatch(/graded.*records are kept/i);
});

describe("moving a skill", () => {
  const kick = { id: "kick", label: "Kick", sort_order: 1 };
  const float = { id: "float", label: "Float", sort_order: 2 };
  const glide = { id: "glide", label: "Glide", sort_order: 3 };
  const level = { ...rows[0], skills: [kick, float, glide] };
  const ok = { error: null };
  const failed = { error: { code: "XX000" } };

  async function moveKickDown(reply: unknown) {
    repo.fetchLevelPage.mockResolvedValue({ ...page, rows: [level, rows[1]] });
    repo.saveSkillOrder.mockResolvedValueOnce(reply);
    const { result } = await mounted();
    act(() => result.current.setExpanded(level.id));
    const reads = repo.fetchLevelPage.mock.calls.length;
    await act(async () => { await result.current.moveSkill(level, 0, 1); });
    await waitFor(() => expect(repo.fetchLevelPage.mock.calls.length).toBe(reads + 1));
    expect(repo.saveSkillOrder.mock.calls).toEqual([[[float, kick, glide]]]);
    expect(result.current.skillBusy).toBe(false);
    return result;
  }

  it("saves the new order once, reads the list again and shows no error", async () => {
    const result = await moveKickDown(ok);
    expect(result.current.skillError).toBeNull();
  });

  it("moves up too, and does nothing past either end", async () => {
    const result = await moveKickDown(ok);
    repo.saveSkillOrder.mockClear().mockResolvedValue(ok);
    await act(async () => { await result.current.moveSkill(level, 0, -1); });
    await act(async () => { await result.current.moveSkill(level, 2, 1); });
    expect(repo.saveSkillOrder).not.toHaveBeenCalled();
    await act(async () => { await result.current.moveSkill(level, 2, -1); });
    expect(repo.saveSkillOrder.mock.calls).toEqual([[[kick, glide, float]]]);
  });

  it("names the skill that did not move, until the next move saves", async () => {
    const result = await moveKickDown(failed);
    expect(result.current.skillError).toBe('Could not finish moving "Kick". Check the order below before you move it again.');
    repo.saveSkillOrder.mockResolvedValueOnce(ok);
    await act(async () => { await result.current.moveSkill(level, 0, 1); });
    expect(result.current.skillError).toBeNull();
  });
});

it("clears the expanded editor without a moved notice when deleting a level after saving a skill", async () => {
  const { result, finish, pending } = await pendingSkill();
  const updated = { ...rows[0], skills: [{ id: "s", label: "Kick", sort_order: 1 }] };
  repo.fetchLevelPage.mockResolvedValueOnce({ ...page, rows: [updated, rows[1]] });
  await act(async () => {
    finish({ error: null });
    await pending;
  });
  expect(result.current.levels[0]).toEqual(updated);
  repo.deleteLevel.mockResolvedValueOnce({ error: null });
  repo.fetchLevelPage.mockResolvedValueOnce({ ...page, rows: [rows[1]], total: 1, scopeTotal: 79 });
  act(() => result.current.setRemoving(updated));
  await act(async () => { await result.current.remove(updated); });
  expect(result.current.levels).toEqual([rows[1]]);
  expect(result.current.moved).toBe(false);
  expect(result.current.expanded).toBeNull();
});

it("shows the moved notice when saving a skill takes its level off the page", async () => {
  const { result, finish, pending } = await pendingSkill();
  repo.fetchLevelPage.mockResolvedValueOnce({ ...page, rows: [rows[1]], total: 1 });
  await act(async () => {
    finish({ error: null });
    await pending;
  });
  expect(result.current.levels).toEqual([rows[1]]);
  expect(result.current.moved).toBe(true);
});

it("reports a failed insert after reopening the same level and preserves its current draft", async () => {
  const { result, finish, pending } = await pendingSkill();
  act(() => result.current.setExpanded(null));
  act(() => result.current.setExpanded(rows[0].id));
  act(() => result.current.setNewSkill("Glide"));
  await act(async () => {
    finish({ error: { code: "XX000" } });
    await pending;
  });
  expect(result.current.newSkill).toBe("Glide");
  expect(result.current.skillError).toMatch(/Kick/);
});

it.each([true, false])("distinguishes automatic page correction from manual paging after adding a skill (blank filter=%s)", async filtered => {
  const lastOffset = filtered ? 100 : 50;
  const ladder = Array.from({ length: lastOffset + 1 }, (_, i) => ({
    ...rows[0], id: String(i), label: "Rung " + i, sort_order: i + 1,
  }));
  const last = ladder[lastOffset];
  let saved = false;
  repo.fetchLevelPage.mockImplementation(async ({ offset, filters }) => {
    const matching = !saved ? ladder : filters.skills?.includes(null)
      ? ladder.slice(0, lastOffset)
      : [...ladder.slice(0, lastOffset), { ...last, skills: [{ id: "s", label: "Kick", sort_order: 1 }] }];
    return { ...page, offset, scopeTotal: ladder.length, summary: { nextOrder: ladder.length + 1 },
      total: matching.length, rows: matching.slice(offset, offset + 50) };
  });
  const { result } = await mounted();
  if (filtered) {
    act(() => result.current.list.change({ filters: { skills: [null] } }));
    await waitFor(() => expect(result.current.list.pending).toBe(false));
  }
  act(() => result.current.list.setOffset(lastOffset));
  await waitFor(() => expect(result.current.levels).toEqual([last]));
  act(() => result.current.setExpanded(last.id));
  act(() => result.current.setNewSkill("Kick"));
  repo.insertSkill.mockImplementationOnce(async () => {
    saved = true;
    return { error: null };
  });
  await act(async () => { await result.current.addSkill(last); });
  if (!filtered) {
    expect(result.current.levels[0].skills[0].label).toBe("Kick");
    act(() => result.current.list.setOffset(0));
  }
  const expectedOffset = filtered ? 50 : 0;
  await waitFor(() => expect(result.current.levels).toEqual(ladder.slice(expectedOffset, expectedOffset + 50)));
  expect(result.current.list.query.offset).toBe(expectedOffset);
  expect(result.current.list.page?.total).toBe(filtered ? 100 : 51);
  expect(result.current.moved).toBe(filtered);
  if (filtered) {
    for (const offset of [0, 50]) {
      act(() => result.current.list.setOffset(offset));
      await waitFor(() => expect(result.current.levels).toEqual(ladder.slice(offset, offset + 50)));
      expect(result.current.moved).toBe(false);
    }
  }
});

it("clears a saved draft without a moved notice after searching during the insert", async () => {
  const { result, finish, pending } = await pendingSkill();
  repo.fetchLevelPage.mockImplementation(async ({ search }) =>
    search ? { ...page, rows: [rows[1]], total: 1 } : page);
  act(() => result.current.list.change({ search: "Bubble" }));
  await waitFor(() => expect(result.current.levels).toEqual([rows[1]]));
  await act(async () => {
    finish({ error: null });
    await pending;
  });
  expect(result.current.moved).toBe(false);
  act(() => result.current.list.change({ search: "" }));
  await waitFor(() => expect(result.current.levels).toEqual(rows));
  expect(result.current.newSkill).toBe("");
  expect(result.current.moved).toBe(false);
});

it("dismisses the moved notice without discarding a newer skill draft", async () => {
  const { result, finish, pending } = await pendingSkill();
  act(() => result.current.setNewSkill("Glide"));
  repo.fetchLevelPage.mockResolvedValueOnce({ ...page, rows: [rows[1]], total: 1 });
  await act(async () => {
    finish({ error: null });
    await pending;
  });
  expect(result.current.moved).toBe(true);
  expect(result.current.newSkill).toBe("Glide");
  act(() => result.current.dismissMoved());
  expect(result.current.moved).toBe(false);
  expect(result.current.expanded).toBe(rows[0].id);
  expect(result.current.newSkill).toBe("Glide");
});
