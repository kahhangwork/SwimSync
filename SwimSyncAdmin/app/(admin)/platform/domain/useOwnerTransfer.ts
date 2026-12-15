
import { useRef, useState } from "react";
import {
  reassignOwner as reassignOwnerRpc,
  tenantAdmins,
} from "../dao/platform.rpc";
import type { TenantAdminOption, TenantRow } from "../types";

export function useOwnerTransfer(
  setMessage: (m: string | null) => void,
  load: () => Promise<void>
) {
const [ownerModal, setOwnerModal] = useState<{
  tenantId: string;
  tenantName: string;
  currentEmail: string | null;
} | null>(null);
const [ownerAdmins, setOwnerAdmins] = useState<TenantAdminOption[]>([]);
const [ownerLoading, setOwnerLoading] = useState(false);
const [ownerChoice, setOwnerChoice] = useState("");
const [ownerSaving, setOwnerSaving] = useState(false);
const [ownerError, setOwnerError] = useState<string | null>(null);

const ownerModalTenantRef = useRef<string | null>(null);

function closeOwnerModal() {
  ownerModalTenantRef.current = null;
  setOwnerModal(null);
}

async function openOwnerModal(t: TenantRow) {
  ownerModalTenantRef.current = t.tenant_id;
  setOwnerModal({
    tenantId: t.tenant_id,
    tenantName: t.display_name,
    currentEmail: t.admin_email,
  });
  setOwnerAdmins([]);
  setOwnerChoice("");
  setOwnerError(null);
  setOwnerLoading(true);
  const { data, error } = await tenantAdmins(t.tenant_id);
  if (ownerModalTenantRef.current !== t.tenant_id) return;
  setOwnerLoading(false);
  if (error) {
    setOwnerError(error.message);
    return;
  }
  setOwnerAdmins((data ?? []) as TenantAdminOption[]);
}

async function reassignOwner() {
  if (!ownerModal || !ownerChoice) return;
  setOwnerSaving(true);
  setOwnerError(null);
  const { error } = await reassignOwnerRpc(ownerModal.tenantId, ownerChoice);
  setOwnerSaving(false);
  if (error) {
    setOwnerError(error.message);
    return;
  }
  const chosen = ownerAdmins.find((a) => a.profile_id === ownerChoice);
  setMessage(
    `${ownerModal.tenantName} is now owned by ${chosen?.email ?? "the selected admin"}.`
  );
  closeOwnerModal();
  await load();
}

  return {
    ownerModal,
    ownerAdmins,
    ownerLoading,
    ownerChoice,
    setOwnerChoice,
    ownerSaving,
    ownerError,
    openOwnerModal,
    closeOwnerModal,
    reassignOwner,
  };
}
