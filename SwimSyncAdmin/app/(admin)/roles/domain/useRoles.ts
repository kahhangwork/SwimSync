"use client";

import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { useLocalTable, type LocalColumn } from "@/components/useLocalTable";
import { usePermissions } from "@/components/PermissionsProvider";
import { gridProblem, NO_ACCESS, type Grid } from "@/lib/permissions";
import * as repo from "../dao/roles.repo";
import { toRoleRows, type RoleRow } from "./rolesRows";

const blank: Grid = { ...NO_ACCESS, operations: "view" };
const columns: LocalColumn<RoleRow, "name">[] = [{ key: "name", label: "Role", text: row => row.name }];
const identity = (row: RoleRow) => row.id;

export function useRoles(adminsChanged = 0, onChanged?: () => void) {
  const { isOwner, tenantId } = usePermissions();
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftGrid, setDraftGrid] = useState<Grid>({ ...NO_ACCESS });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RoleRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const table = useLocalTable(roles, columns, identity, { key: "name", dir: "asc" });
  const saved = roles.find(role => role.id === editing)?.grid ?? blank;
  const canEdit = isOwner && !failed && !loading;

  const load = useGuardedLoad(async (isStale, mode: "fresh" | "after-write" | "background" = "fresh") => {
    if (mode !== "background") {
      setLoading(true);
      setFailed(false);
    }
    if (mode === "fresh") setRoles([]);
    try {
      if (!tenantId) throw new Error("No business selected");
      const data = await repo.loadRoleData(tenantId);
      if (isStale()) return;
      setRoles(toRoleRows(data.roles, data.permissions, data.holders));
      setFailed(false);
    } catch {
      if (!isStale()) setFailed(true);
    } finally {
      if (!isStale()) setLoading(false);
    }
  });

  useEffect(() => {
    void load(adminsChanged > 0 ? "background" : "fresh");
  }, [load, tenantId, adminsChanged]);

  function openNew() {
    setNotice(null);
    setEditing("new");
    setDraftName("");
    setDraftGrid({ ...blank });
    setSaveError(null);
  }

  function openEdit(role: RoleRow) {
    setNotice(null);
    setEditing(role.id);
    setDraftName(role.name);
    setDraftGrid({ ...role.grid });
    setSaveError(null);
  }

  async function save() {
    if (!isOwner || saving) return;
    const problem = gridProblem(draftGrid);
    if (problem) return setSaveError(problem);
    if (!draftName.trim()) return setSaveError("Give the role a name.");
    setSaving(true);
    setSaveError(null);
    try {
      let error: { message: string } | null = null;
      if (editing === "new") {
        ({ error } = await repo.createRole(draftName.trim(), draftGrid));
      } else if (editing) {
        const current = roles.find((r) => r.id === editing);
        if (current && current.name !== draftName.trim()) {
          ({ error } = await repo.renameRole(editing, draftName.trim()));
        }
        if (!error) ({ error } = await repo.updateRolePermissions(editing, draftGrid));
        if (error) {
          onChanged?.();
          void load("background");
        }
      }
      if (error) return setSaveError(error.message);
    } catch {
      setSaveError("Connection lost. Reload to check whether your role changes were saved.");
      return;
    } finally {
      setSaving(false);
    }
    setNotice("Role saved.");
    setEditing(null);
    onChanged?.();
    await load("after-write");
  }

  function askRemove(role: RoleRow) {
    setNotice(null);
    setDeleteError(null);
    setDeleteTarget(role);
  }

  async function confirmRemove() {
    if (!isOwner || deleting || !deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const { error } = await repo.deleteRole(deleteTarget.id);
      if (error) return setDeleteError(error.message);
    } catch {
      setDeleteError("Connection lost. Reload to check whether the role was deleted.");
      return;
    } finally {
      setDeleting(false);
    }
    setNotice("Role deleted.");
    setDeleteTarget(null);
    onChanged?.();
    await load("after-write");
  }

  return {
    table, saved, failed, notice, retry: () => load(), loading, nothingLoaded: loading && !roles.length, canEdit,
    editing, setEditing, draftName, setDraftName, draftGrid, setDraftGrid,
    saving, saveError, openNew, openEdit, save,
    deleteTarget, setDeleteTarget, deleting, deleteError, askRemove, confirmRemove,
  };
}
