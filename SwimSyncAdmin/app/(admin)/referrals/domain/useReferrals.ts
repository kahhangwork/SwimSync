import { useGuardedLoad } from "@/components/useGuardedLoad";
import { useEffect, useRef, useState } from "react";
import { toMemberships, toReferrals, toRewards } from "./referralRows";
import * as repo from "../dao/referrals.repo";
import * as rpc from "../dao/referrals.rpc";
import type { Membership, Referral, Reward, Settings } from "../types";

export function useReferrals() {
  const [tenant, setTenant] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [settings, setSettings] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);

  const [grantModal, setGrantModal] = useState(false);
  const [grantParent, setGrantParent] = useState("");
  const [grantReason, setGrantReason] = useState("");
  const [busy, setBusy] = useState(false);

  const pending = useRef(false);
  const load = useGuardedLoad(async (isStale, changed = false, keepSettings = false) => {
    if (!changed) setLoading(true);
    setError(null);
    try {
      const t = await repo.myTenantId();
      if (!t || (tenant && t !== tenant)) throw new Error();
      const [policy, families, history, benefits] = await Promise.all([
        repo.loadSettings(t), repo.loadMemberships(t), repo.loadReferrals(t), repo.loadRewards(t),
      ]);
      if (isStale()) return;
      if (policy.error || !policy.data || families.error || !families.data ||
        history.error || !history.data || benefits.error || !benefits.data) throw new Error();
      const mems = toMemberships(families.data);
      const names = new Map(mems.map(m => [m.parent_id, m.name]));
      const records = toReferrals(history.data, names);
      const grants = toRewards(benefits.data, names);
      setTenant(t);
      if (!keepSettings) setSettings(policy.data as Settings);
      setMemberships(mems);
      setGrantParent(current => names.has(current) ? current : "");
      setReferrals(records);
      setRewards(grants);
      setLoadFailed(false);
    } catch {
      if (isStale()) return;
      setMemberships([]);
      setReferrals([]);
      setRewards([]);
      setSettings(null);
      setGrantModal(false);
      setGrantParent("");
      setGrantReason("");
      setLoadFailed(true);
      setError(changed ? "The change succeeded. Retry to reload referral details." : "Could not load referral details. Please retry.");
    } finally {
      if (!isStale()) setLoading(false);
    }
  });

  useEffect(() => {
    void load();
  }, [load]);

  async function write(
    send: () => PromiseLike<{ error: { message: string } | null; status?: number }>,
    kind: "settings" | "grant" | "row",
  ) {
    if (pending.current || loading || loadFailed || !tenant) return;
    pending.current = true;
    const setPending = kind === "settings" ? setSaving : setBusy;
    setPending(true);
    setError(null);
    try {
      const { error, status } = await send();
      if (status === 0 || status === 408 || (status && status >= 500)) throw new Error();
      if (error) {
        setError(error.message);
        return;
      }
      if (kind === "grant") {
        setGrantModal(false);
        setGrantParent("");
        setGrantReason("");
      }
      await load(true, kind !== "settings");
    } catch {
      setGrantModal(false);
      setGrantParent("");
      setGrantReason("");
      setMemberships([]);
      setReferrals([]);
      setRewards([]);
      setSettings(null);
      setLoadFailed(true);
      setError("Connection lost. Retry to check whether the change went through before trying again.");
    } finally {
      pending.current = false;
      setPending(false);
    }
  }

  async function saveSettings() {
    if (!tenant || !settings) return;
    await write(() => repo.saveSettings(tenant, settings), "settings");
  }

  async function toggleCode(m: Membership) {
    await write(() => rpc.setReferralCodeDisabled({
      p_parent_tenant_id: m.membership_id, p_disabled: !m.disabled_at,
    }), "row");
  }

  async function grant() {
    if (!memberships.some(m => m.parent_id === grantParent)) {
      setGrantParent("");
      setError("Choose a family from the current list.");
      return;
    }
    await write(() => rpc.grantReferralReward({
      p_parent_id: grantParent, p_reason: grantReason.trim() || "Goodwill",
    }), "grant");
  }

  async function voidReward(id: string) {
    const reason = window.prompt("Reason for voiding this reward?");
    if (reason === null) return;
    await write(() => rpc.voidReferralReward({ p_reward_id: id, p_reason: reason.trim() || "Voided" }), "row");
  }

  async function voidReferral(id: string) {
    const reason = window.prompt(
      "Reason for voiding this referral? This also voids their unused first-package discount and cannot be undone.",
    );
    if (reason === null) return;
    await write(() => rpc.voidReferral({ p_referral_id: id, p_reason: reason.trim() }), "row");
  }

  return {
    loading, error,
    loadFailed, retry: () => load(),
    settings, setSettings, saving, saveSettings,
    memberships, referrals, rewards,
    grantModal, setGrantModal: (open: boolean) => {
      setError(null);
      if (!open) {
        setGrantParent("");
        setGrantReason("");
      }
      setGrantModal(open);
    },
    grantParent, setGrantParent, grantReason, setGrantReason,
    busy, toggleCode, grant, voidReward, voidReferral,
  };
}
