import { updateStudentLevel as fromRoster } from "../../classes/dao/classes.repo";
import { beforeEach, expect, it, vi } from "vitest";
import { promoteStudent } from "../[classId]/dao/assessClass.repo";
import { updateStudentLevel } from "../../students/dao/students.repo";

const { update, eq, is, select, answer } = vi.hoisted(() => ({
  update: vi.fn(), eq: vi.fn(), is: vi.fn(), select: vi.fn(), answer: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  supabase: { from: (table: string) => {
    expect(table).toBe("students");
    const chain = {
      update: update.mockReturnThis(), eq: eq.mockReturnThis(), is: is.mockReturnThis(), select: select.mockReturnThis(),
      then: (resolve: (v: unknown) => void) => resolve(answer()),
    };
    return chain;
  } },
}));

beforeEach(() => { vi.resetAllMocks(); });

it.each([promoteStudent, updateStudentLevel, fromRoster])("requires the student and target level from %s", async save => {
  const target = { id: "child", level_id: "next" };
  for (const data of [null, [], [target, target], [{ ...target, id: "other" }], [{ ...target, level_id: "old" }]]) {
    answer.mockReturnValueOnce({ error: null, data });
    expect((await save("child", "next", "previous")).error?.message).toBeTruthy();
  }
  answer.mockReturnValueOnce({ error: null, data: [target] });
  expect((await save("child", "next", "previous")).error).toBeNull();
  expect(update).toHaveBeenCalledWith({ level_id: "next" });
  expect(eq).toHaveBeenCalledWith("id", "child");
  expect(eq).toHaveBeenCalledWith("level_id", "previous");
  expect(select).toHaveBeenCalledWith("id, level_id");
});

it("preserves the cross-business refusal and verifies unsetting", async () => {
  answer.mockReturnValueOnce({ error: { code: "23514", message: "denied" } });
  expect((await updateStudentLevel("child", "next", "previous")).error?.code).toBe("23514");
  answer.mockReturnValueOnce({ data: [{ id: "child", level_id: null }], error: null });
  expect((await updateStudentLevel("child", null, "previous")).error).toBeNull();
});

it("guards the starting level during promotion", async () => {
  answer.mockReturnValueOnce({ data: [], error: null });
  expect((await promoteStudent("child", "next", "previous")).error).toBeTruthy();
  expect(eq).toHaveBeenCalledWith("level_id", "previous");
});

it("only assigns a first level while the row still has none", async () => {
  answer.mockReturnValueOnce({ data: [], error: null });
  expect((await updateStudentLevel("child", "next", null)).error).toBeTruthy();
  expect(is).toHaveBeenCalledWith("level_id", null);
});
