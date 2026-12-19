
import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useCallback, useEffect, useState } from "react";
import type { AdminRow } from "../types";
import * as repo from "../dao/admins.repo";
import { removeAdminRole } from "../dao/admins.rpc";
import { authedFetch, listAdmins } from "../dao/admins.api";
import { usePermissions } from "@/components/PermissionsProvider";
import { can } from "@/lib/permissions";
import { assignableRoles, defaultInviteRoleId, toRoleOptions } from "./adminRoles";
import type { RoleOption } from "../types";
import { mergeStatuses, toAdminRows } from "./adminsRows";

export function useAdmins() {
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [inviteRoleId, setInviteRoleId] = useState<string | null>(null);
  const { perms, isOwner: iAmOwner } = usePermissions();
  const canManage = can(perms, "admins", "edit");
  const assignable = assignableRoles(roles, iAmOwner, perms.levels);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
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

  const loadAdmins = useCallback(async () => {
    setPageError(null);
    const { data: auth } = await repo.getUser();
    const myId = auth.user?.id;

    const [{ data: profiles, error: profilesError }, { data: tenants }, { data: coachRows }, { data: roleRows }, { data: permRows }] =
      await Promise.all([
        repo.loadProfiles(),
        repo.loadTenants(),
        repo.loadCoaches(),
        repo.loadRoles(),
        repo.loadRolePermissions(),
      ]);
    setLoadFailed(!!profilesError);
    setRoles(toRoleOptions(roleRows ?? [], permRows ?? []));

    const ownerId = (tenants ?? [])[0]?.owner_profile_id ?? null;
    const coachIds = new Set((coachRows ?? []).map((c) => c.profile_id));

    setAdmins(toAdminRows(profiles ?? [], ownerId, coachIds));
    setIsOwner(!!myId && myId === ownerId);
    setLoading(false);

    const json = await listAdmins();
    if (!json?.admins) return;
    setAdmins((rows) => mergeStatuses(rows, json.admins as AdminRow[]));
  }, []);

  useEffect(() => {
    loadAdmins();
  }, [loadAdmins]);

  async function handleInvite() {
    if (!name.trim() || !email.trim()) {
      setInviteError("Name and email are required.");
      return;
    }
    if (phone.trim() && !contactNumber(phone)) return setInviteError(phoneError);
    setInviting(true);
    setInviteError(null);
    const { ok, json } = await authedFetch("/api/invite-admin", {
      name,
      email,
      phone,
      isCoach: isCoachInvite,
      roleId: inviteRoleId ?? defaultInviteRoleId(assignable),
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
    await loadAdmins();
    if(json.phoneSaved===false)setPageError("Admin created, but the phone was not saved. Ask them to update their contact details.");
  }

  async function changeRole(row: AdminRow, roleId: string) {
    setBusyRow(row.id);
    setPageError(null);
    const { error } = await repo.assignRole(row.id, roleId);
    setBusyRow(null);
    if (error) {
      setPageError(error.message);
      return;
    }
    loadAdmins();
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
    loadAdmins();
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
    loadAdmins();
  }

  function openInvite() {
    setName("");
    setEmail("");
    setPhone("");
    setIsCoachInvite(false);
    setInviteError(null);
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
    inviteRoleId: inviteRoleId ?? defaultInviteRoleId(assignable),
    setInviteRoleId,
    changeRole,
    admins,
    isOwner,
    loading,
    loadFailed,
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
