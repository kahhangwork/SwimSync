import { useEffect, useState } from "react";
import { useTableSort } from "@/components/Table";
import * as repo from "../dao/levels.repo";
import { toLevels } from "./levelRows";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";
import { nextRank, describeDeleteError, type GradeLevel } from "./skillScale";
import type { Level, Skill } from "../types";

export function useLevels() {
  const [levels, setLevels] = useState<Level[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editing, setEditing] = useState<Level | null>(null);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [sortOrder, setSortOrder] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Level | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [newSkill, setNewSkill] = useState("");
  const [skillBusy, setSkillBusy] = useState(false);
  const [skillError, setSkillError] = useState<string | null>(null);

  const [gradeScale, setGradeScale] = useState<GradeLevel[]>([]);
  const [scaleOpen, setScaleOpen] = useState(false);
  const [newGrade, setNewGrade] = useState("");
  const [scaleBusy, setScaleBusy] = useState(false);
  const [scaleError, setScaleError] = useState<string | null>(null);

  useEffect(() => {
    load();
    loadScale();
  }, []);

  async function myTenantId(): Promise<string | null> {
    const userId = (await repo.getAuthUser()).data.user?.id;
    if (!userId) return null;
    return (await repo.profileTenant(userId)).data?.tenant_id ?? null;
  }

  async function load() {
    setLoading(true);
    const { data, error: failed } = await repo.loadLevels();
    setLoadFailed(!!failed);

    setLevels(toLevels(data));
    setLoading(false);
  }

  function openCreate() {
    setEditing(null);
    setCreating(true);
    setLabel("");
    setSortOrder(String((levels.at(-1)?.sort_order ?? 0) + 1));
    setNote("");
    setError(null);
  }

  function openEdit(l: Level) {
    setCreating(false);
    setEditing(l);
    setLabel(l.label);
    setSortOrder(String(l.sort_order));
    setNote(l.note ?? "");
    setError(null);
  }

  function close() {
    setCreating(false);
    setEditing(null);
    setError(null);
  }

  async function save() {
    const trimmed = label.trim();
    if (!trimmed) {
      setError("A level needs a name.");
      return;
    }
    if (sortOrder.trim() === "" || !Number.isFinite(Number(sortOrder))) {
      setError("Order must be a number.");
      return;
    }

    setBusy(true);
    setError(null);
    const payload = { label: trimmed, sort_order: Number(sortOrder), note: note.trim() || null };

    let err;
    if (editing) {
      ({ error: err } = await repo.updateLevel(editing.id, payload));
    } else {
      const tenant_id = await myTenantId();
      if (!tenant_id) {
        setBusy(false);
        setError(NO_TENANT_MESSAGE);
        return;
      }
      ({ error: err } = await repo.insertLevel({ ...payload, tenant_id }));
    }

    setBusy(false);

    if (err) {
      setError(
        err.code === "23505"
          ? `You already have a level called "${trimmed}".`
          : "Could not save. Please try again."
      );
      return;
    }
    close();
    load();
  }

  async function remove(l: Level) {
    setBusy(true);
    setRemoveError(null);
    const { error: err } = await repo.deleteLevel(l.id);
    setBusy(false);
    if (err) {
      setRemoveError(describeDeleteError(err, "level"));
      return;
    }
    setRemoving(null);
    load();
  }

  async function loadScale() {
    const { data } = await repo.loadGradeScale();
    setGradeScale((data ?? []) as GradeLevel[]);
  }

  async function addGrade() {
    const trimmed = newGrade.trim();
    if (!trimmed) return;
    setScaleBusy(true);
    setScaleError(null);
    const tenant_id = await myTenantId();
    if (!tenant_id) {
      setScaleBusy(false);
      setScaleError(NO_TENANT_MESSAGE);
      return;
    }
    const { error: err } = await repo.insertGrade({
      label: trimmed,
      rank: nextRank(gradeScale),
      tenant_id,
    });
    setScaleBusy(false);
    if (err) {
      setScaleError(
        err.code === "23505"
          ? `You already have a grade called "${trimmed}".`
          : "Could not add that grade."
      );
      return;
    }
    setNewGrade("");
    loadScale();
  }

  async function renameGrade(g: GradeLevel, label: string) {
    const trimmed = label.trim();
    if (!trimmed || trimmed === g.label) return;
    setScaleBusy(true);
    setScaleError(null);
    const { error: err } = await repo.renameGrade(g.id, trimmed);
    setScaleBusy(false);
    if (err) {
      setScaleError(
        err.code === "23505"
          ? `You already have a grade called "${trimmed}".`
          : "Could not rename that grade."
      );
      return;
    }
    loadScale();
  }

  async function removeGrade(g: GradeLevel) {
    setScaleBusy(true);
    setScaleError(null);
    const { error: err } = await repo.deleteGrade(g.id);
    setScaleBusy(false);
    if (err) {
      setScaleError(describeDeleteError(err, "grade"));
      return;
    }
    loadScale();
  }

  async function addSkill(level: Level) {
    const trimmed = newSkill.trim();
    if (!trimmed) return;

    setSkillBusy(true);
    setSkillError(null);
    const { error: err } = await repo.insertSkill({
      level_id: level.id,
      label: trimmed,
      sort_order: (level.skills.at(-1)?.sort_order ?? 0) + 1,
    });
    setSkillBusy(false);

    if (err) {
      setSkillError(
        err.code === "23505"
          ? `"${trimmed}" is already listed at this level.`
          : "Could not add that skill."
      );
      return;
    }
    setNewSkill("");
    load();
  }

  async function removeSkill(skill: Skill) {
    setSkillBusy(true);
    setSkillError(null);
    const { error: err } = await repo.deleteSkill(skill);
    setSkillBusy(false);
    if (err) {
      setSkillError(describeDeleteError(err, "skill"));
      return;
    }
    load();
  }

  async function moveSkill(level: Level, index: number, delta: number) {
    const a = level.skills[index];
    const b = level.skills[index + delta];
    if (!a || !b) return;

    setSkillBusy(true);
    await repo.setSkillSortOrder(a.id, b.sort_order);
    await repo.setSkillSortOrder(b.id, a.sort_order);
    setSkillBusy(false);
    load();
  }

  const sort = useTableSort<Level>({
    key: "sort_order",
    accessors: { skills: (l) => l.skills.length },
  });
  const visible = sort.apply(levels);

  return {
    levels,
    loading,
    loadFailed,
    editing,
    creating,
    label,
    setLabel,
    sortOrder,
    setSortOrder,
    note,
    setNote,
    busy,
    error,
    removing,
    setRemoving,
    removeError,
    setRemoveError,
    expanded,
    setExpanded,
    newSkill,
    setNewSkill,
    skillBusy,
    skillError,
    gradeScale,
    scaleOpen,
    setScaleOpen,
    newGrade,
    setNewGrade,
    scaleBusy,
    scaleError,
    setScaleError,
    openCreate,
    openEdit,
    close,
    save,
    remove,
    addGrade,
    renameGrade,
    removeGrade,
    addSkill,
    removeSkill,
    moveSkill,
    sort,
    visible,
  };
}

export type LevelsState = ReturnType<typeof useLevels>;
