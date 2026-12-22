
import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import type { AdminRow } from "../types";
import * as repo from "../dao/admins.repo";
import { removeAdminRole } from "../dao/admins.rpc";
import { authedFetch, listAdmins } from "../dao/admins.api";
import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";
import { assignableRoles, defaultInviteRoleId } from "./adminRoles";
import type { RoleOption } from "../types";
import { adminList } from "./adminsRows";

async function assign(row: AdminRow, roleId: string): Promise<string | null> {
  const lost = `Connection lost while changing the role for ${row.fullName || row.email}. Check the role shown before trying again.`;
  try {
    const { error, status } = await repo.assignRole(row.id, roleId);
    if (status === 0) return lost;
    return error ? error.message || "The role was not changed." : null;
  } catch {
    return lost;
  }
}

export function useAdmins(rolesChanged = 0, onChanged?: () => void) {
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [inviteRoleId, setInviteRoleId] = useState<string | null>(null);
  const { perms, isOwner: iAmOwner } = usePermissions();
  const assignable = assignableRoles(roles, iAmOwner && isOwner, perms.levels);
  const roleGone = inviteRoleId !== null && !assignable.some((r) => r.id === inviteRoleId);
  const chosenRoleId = roleGone ? null : inviteRoleId ?? defaultInviteRoleId(assignable);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const canManage = !loading && !loadFailed && can(perms, "admins", "edit");
  const [pageError, setPageError] = useState<string | null>(null);

  const [showInvite, setShowInvite] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [isCoachInvite, setIsCoachInvite] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteLinkWarning, setInviteLinkWarning] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<AdminRow | null>(null);
  const [deleteWord, setDeleteWord] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [busyRow, setBusyRow] = useState<string | null>(null);

  const loadAdmins = useGuardedLoad(async (isStale, changed = false, inBackground = false) => {
    if (!inBackground) {
      setPageError(null);
      setLoading(true);
      setLoadFailed(false);
      setAdmins([]);
    }
    try {
      const result = adminList(await listAdmins());
      if (isStale()) return;
      setAdmins(result.admins);
      setIsOwner(result.isOwner);
      setRoles(result.roles);
      if (loadFailed) setPageError(null);
      setLoadFailed(false);
    } catch {
      if (isStale()) return;
      setLoadFailed(true);
      setPageError(changed ? "The change succeeded. Could not load admin accounts. Please try again." : "Could not load admin accounts. Please try again.");
    } finally {
      if (!isStale()) setLoading(false);
    }
  });

  useEffect(() => {
    void loadAdmins(false, rolesChanged > 0);
  }, [loadAdmins, rolesChanged]);

  function reloadChanged() {
    onChanged?.();
    return loadAdmins(true);
  }

  async function handleInvite() {
    if (!name.trim() || !email.trim()) {
      setInviteError("Name and email are required.");
      return;
    }
    if (phone.trim() && !contactNumber(phone)) return setInviteError(phoneError);
    if (roleGone) return setInviteError("Choose a role.");
    setInviting(true);
    setInviteError(null);
    const { ok, json } = await authedFetch("/api/invite-admin", {
      name,
      email,
      phone,
      isCoach: isCoachInvite,
      roleId: chosenRoleId,
    });
    setInviting(false);
    if (!ok) {
      setInviteError(json.error ?? "Failed to invite the admin.");
      return;
    }
    setShowInvite(false);
    setName("");
    setEmail("");
    setPhone("");
    setIsCoachInvite(false);
    if (!json.emailSent && json.inviteLink) {
      setInviteLinkWarning(json.inviteLink);
    }
    await reloadChanged();
    if (json.phoneSaved === false) {
      setPageError(previous => [previous, "Admin created, but the phone was not saved. Ask them to update their contact details."].filter(Boolean).join(" "));
    }
  }

  async function changeRole(row: AdminRow, roleId: string) {
    setBusyRow(row.id);
    setPageError(null);
    const refusal = await assign(row, roleId);
    if (!refusal) {
      setBusyRow(null);
      return reloadChanged();
    }
    setPageError(refusal);
    onChanged?.();
    await loadAdmins(false, true);
    setBusyRow(null);
    setPageError(previous => previous === null || previous === refusal ? refusal : `${refusal} ${previous}`);
  }

  async function rowAction(row: AdminRow, path: string) {
    setBusyRow(row.id);
    setPageError(null);
    const { ok, json } = await authedFetch(path, { profileId: row.id });
    setBusyRow(null);
    if (!ok) {
      setPageError(json.error ?? "The action failed.");
      if (json.inviteLink) setInviteLinkWarning(json.inviteLink);
      return;
    }
    if (json.inviteLink) setInviteLinkWarning(json.inviteLink);
    await reloadChanged();
  }

  async function handleDelete() {
    if (!deleteTarget || deleteWord !== "DELETE") return;
    setDeleting(true);
    setDeleteError(null);

    if (deleteTarget.isCoach) {
      const { error } = await removeAdminRole(deleteTarget.id);
      setDeleting(false);
      if (error) {
        setDeleteError(error.message);
        return;
      }
    } else {
      const { ok, json } = await authedFetch("/api/delete-admin", {
        profileId: deleteTarget.id,
      });
      setDeleting(false);
      if (!ok) {
        setDeleteError(json.error ?? "Failed to delete the admin.");
        return;
      }
    }

    setDeleteTarget(null);
    setDeleteWord("");
    await reloadChanged();
  }

  function openInvite() {
    setName("");
    setEmail("");
    setPhone("");
    setIsCoachInvite(false);
    setInviteError(null);
    setInviteRoleId(defaultInviteRoleId(assignable));
    setShowInvite(true);
  }

  function openDelete(admin: AdminRow) {
    setDeleteWord("");
    setDeleteError(null);
    setDeleteTarget(admin);
  }

  return {
    roles,
    assignable,
    canManage,
    inviteRoleId: chosenRoleId,
    setInviteRoleId,
    changeRole,
    admins,
    isOwner,
    loading,
    loadFailed,
    reload: () => loadAdmins(),
    pageError,
    showInvite,
    setShowInvite,
    name,
    setName,
    email,
    setEmail,
    phone,
    setPhone,
    isCoachInvite,
    setIsCoachInvite,
    inviting,
    inviteError,
    inviteLinkWarning,
    setInviteLinkWarning,
    deleteTarget,
    setDeleteTarget,
    deleteWord,
    setDeleteWord,
    deleting,
    deleteError,
    busyRow,
    handleInvite,
    rowAction,
    handleDelete,
    openInvite,
    openDelete,
  };
}
