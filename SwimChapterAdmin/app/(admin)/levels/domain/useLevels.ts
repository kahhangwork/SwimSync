import { useEffect, useState } from "react";
import { useServerTable } from "@/components/useServerTable";
import * as repo from "../dao/levels.repo";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";
import { nextRank, describeDeleteError, type GradeLevel } from "./skillScale";
import type { Level, LevelColumn, LevelQuery, LevelSummary, Skill } from "../types";

const initial: LevelQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "sort_order", dir: "asc" }, offset: 0, limit: 50,
};

export function useLevels() {
  const list = useServerTable<Level, LevelColumn, LevelColumn, "all", LevelSummary>(
    initial, repo.fetchLevelPage, repo.fetchLevelChoices,
  );
  const levels = list.pending ? [] : list.page?.rows ?? [];
  const [editing, setEditing] = useState<Level | null>(null);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [sortOrder, setSortOrder] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Level | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [editor, setEditor] = useState<{
    expanded: string | null;
    changed: boolean;
    navigation: symbol;
    draft: { text: string };
    skillError: string | null;
  }>({ changed: false, navigation: Symbol(), expanded: null, draft: { text: "" }, skillError: null });
  const { expanded, draft: { text: newSkill }, skillError } = editor;
  const [skillBusy, setSkillBusy] = useState(false);

  const [gradeScale, setGradeScale] = useState<GradeLevel[]>([]);
  const [scaleOpen, setScaleOpen] = useState(false);
  const [newGrade, setNewGrade] = useState("");
  const [scaleBusy, setScaleBusy] = useState(false);
  const [scaleError, setScaleError] = useState<string | null>(null);

  useEffect(() => {
    loadScale();
  }, []);

  async function myTenantId(): Promise<string | null> {
    const userId = (await repo.getAuthUser()).data.user?.id;
    if (!userId) return null;
    return (await repo.profileTenant(userId)).data?.tenant_id ?? null;
  }

  function setExpanded(id: string | null) {
    setEditor({ changed: false, navigation: Symbol(), expanded: id, draft: { text: "" }, skillError: null });
  }

  function setNewSkill(value: string) {
    setEditor(current => ({ ...current, draft: { text: value }, skillError: null }));
  }

  function openCreate() {
    if (list.pending || !list.page?.summary) return;
    setEditing(null);
    setCreating(true);
    setLabel("");
    setSortOrder(String(list.page.summary.nextOrder));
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
    setEditor(current => ({ ...current, changed: false, navigation: Symbol() }));
    list.reload();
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
    setEditor(current => current.expanded === l.id
      ? { expanded: null, changed: false, navigation: Symbol(), draft: { text: "" }, skillError: null }
      : { ...current, changed: false, navigation: Symbol() });
    list.reload();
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
    if (!trimmed || skillBusy || expanded !== level.id) return;

    const submitted = { ...editor, skillError: null };
    setEditor(submitted);
    setSkillBusy(true);
    const { error: err } = await repo.insertSkill({
      level_id: level.id,
      label: trimmed,
      sort_order: (level.skills.at(-1)?.sort_order ?? 0) + 1,
    });
    setSkillBusy(false);

    if (err) {
      const message = err.code === "23505"
        ? `"${trimmed}" is already listed at this level.`
        : `Could not add "${trimmed}". Please try again.`;
      setEditor(current => current.expanded === submitted.expanded ? { ...current, skillError: message } : current);
      return;
    }
    setEditor(current => current.expanded === submitted.expanded
      ? { ...current, changed: current.navigation === submitted.navigation, draft: current.draft === submitted.draft ? { text: "" } : current.draft }
      : current);
    list.reload();
  }

  async function removeSkill(skill: Skill) {
    const submitted = { ...editor, skillError: null };
    setEditor(submitted);
    setSkillBusy(true);
    const { error: err } = await repo.deleteSkill(skill);
    setSkillBusy(false);
    if (err) {
      const message = describeDeleteError(err, "skill");
      setEditor(current => current.expanded === submitted.expanded ? { ...current, skillError: message } : current);
      return;
    }
    setEditor(current => current.expanded === submitted.expanded ? { ...current, changed: current.navigation === submitted.navigation } : current);
    list.reload();
  }

  async function moveSkill(level: Level, index: number, delta: number) {
    const skills = [...level.skills];
    const [skill] = skills.splice(index, 1);
    if (!skill || !level.skills[index + delta]) return;
    skills.splice(index + delta, 0, skill);

    const submitted = { ...editor, skillError: null };
    setEditor(submitted);
    setSkillBusy(true);
    const { error: err } = await repo.saveSkillOrder(skills);
    setSkillBusy(false);
    if (err) {
      const message = `Could not finish moving "${skill.label}". Check the order below before you move it again.`;
      setEditor(current => current.expanded === submitted.expanded ? { ...current, skillError: message } : current);
    }
    list.reload();
  }

  function navigate() {
    setEditor(current => ({ ...current, changed: false, navigation: Symbol() }));
  }

  return {
    list: {
      ...list,
      sort: {
        ...list.sort,
        toggle(key: string, firstDir?: "asc" | "desc") {
          navigate();
          list.sort.toggle(key, firstDir);
        },
      },
      setOffset(offset: number) {
        navigate();
        list.setOffset(offset);
      },
      change(patch: Parameters<typeof list.change>[0]) {
        navigate();
        list.change(patch);
      },
      setFilters(filters: LevelQuery["filters"]) {
        navigate();
        list.setFilters(filters);
      },
      clearAll() {
        navigate();
        list.clearAll();
      },
    },
    levels,
    loading: list.pending,
    loadFailed: list.error !== null,
    dismissMoved: () => setEditor(current => ({ ...current, changed: false })),
    moved: editor.changed && !list.pending &&
      list.error === null && !levels.some(level => level.id === expanded),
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
    visible: levels,
  };
}

export type LevelsState = ReturnType<typeof useLevels>;
