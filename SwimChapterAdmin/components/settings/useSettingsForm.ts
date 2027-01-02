"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePermissions } from "@/components/PermissionsProvider";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { can, type AdminArea } from "@/lib/permissions";
import { clearDraft, readDraft, replaceDraft, writeDraft, type SettingsOwner } from "@/lib/settingsDrafts";

type Failure = { message: string; code?: string } | null;

export type SettingsSpec<V> = {
  id: string;
  area: AdminArea;
  areaOf?: (key: keyof V & string) => AdminArea | readonly AdminArea[];
  alsoNeeds?: AdminArea;
  labels: { [K in keyof V]: string };
  groups: readonly (readonly (keyof V & string)[])[];
  check: (values: V) => string | null;
  checkChange?: (values: V, saved: V) => string | null;
  describe: <K extends keyof V & string>(key: K, value: V[K]) => string;
  load: (tenantId: string) => PromiseLike<{ data: V | null; error: Failure }>;
  save: (tenantId: string, patch: Partial<V>, seen: Partial<V>) => PromiseLike<{ data: V | null; error: Failure; status?: number }>;
};

type Edit<V> = { base: Partial<V>; mine: Partial<V> };
type Draft<V> = Record<string, Edit<V>>;
export type Clash = { group: string; name: string; theirs: string; mine: string };

export const SETTINGS_SAVED = "swimsync:settings-saved";

const announceSaved = () => window.dispatchEvent(new Event(SETTINGS_SAVED));

const pick = <V,>(values: V, keys: readonly (keyof V)[]) =>
  Object.fromEntries(keys.map((k) => [k, values[k]])) as Partial<V>;
const same = <V,>(a: Partial<V>, b: Partial<V>, keys: readonly (keyof V)[]) => keys.every((k) => Object.is(a[k], b[k]));
const uncertain = (status?: number) => status === 0 || status === 408 || (status !== undefined && status >= 500);

export function useSettingsForm<V extends object>(spec: SettingsSpec<V>) {
  const { userId, tenantId, perms } = usePermissions();
  const allowed = !spec.alsoNeeds || can(perms, spec.alsoNeeds, "edit");
  const canEditKey = (key: keyof V & string) => allowed && [spec.areaOf?.(key) ?? spec.area].flat().every((area) => can(perms, area, "edit"));
  const canEdit = spec.areaOf ? spec.groups.some((keys) => keys.some(canEditKey)) : allowed && can(perms, spec.area, "edit");
  const owner = useMemo<SettingsOwner | null>(
    () => (userId && tenantId ? { userId, tenantId } : null),
    [userId, tenantId]
  );

  const [saved, setSaved] = useState<V | null>(null);
  const [draft, setDraftState] = useState<Draft<V>>({});
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [clashes, setClashes] = useState<{ list: Clash[]; fresh: V } | null>(null);
  const busy = useRef(false);
  const unsure = useRef(false);

  const idOf = (keys: readonly string[]) => keys.join(",");
  const keysOf = (group: string) => spec.groups.find((keys) => idOf(keys) === group) ?? [];
  const nameOf = (group: string) => keysOf(group).map((k) => spec.labels[k]).join(", ");

  function setDraft(next: Draft<V>) {
    setDraftState(next);
    if (!owner) return;
    if (Object.keys(next).length > 0) writeDraft(owner, spec.id, next);
    else clearDraft(owner, spec.id);
  }

  function restore(data: V): Draft<V> {
    const kept = owner && canEdit ? readDraft(owner, spec.id) : null;
    if (!kept || typeof kept !== "object") return {};
    return Object.fromEntries(
      Object.entries(kept as Draft<V>).filter(([group, edit]) => {
        const keys = keysOf(group);
        return (
          keys.length > 0 &&
          keys.every((k) => canEditKey(k) && k in data && edit?.base && edit.mine && k in edit.base && k in edit.mine) &&
          !same(edit.mine, data, keys)
        );
      })
    );
  }

  const load = useGuardedLoad(async (isStale) => {
    setSaved(null);
    setFailed(false);
    setProblem(null);
    if (!owner) return;
    try {
      const { data, error } = await spec.load(owner.tenantId);
      if (isStale()) return;
      if (error || !data) throw new Error();
      setSaved(data);
      setDraft(restore(data));
      if (unsure.current) announceSaved();
      unsure.current = false;
    } catch {
      if (!isStale()) setFailed(true);
    }
  });

  useEffect(() => {
    void load();
  }, [load, owner]);

  const values = saved && (Object.assign({}, saved, ...Object.values(draft).map((e) => e.mine)) as V);
  const dirty = Object.keys(draft).length > 0;

  function set<K extends keyof V & string>(key: K, value: V[K]) {
    if (!saved || !canEditKey(key) || saving) return;
    const keys = spec.groups.find((group) => group.includes(key));
    if (!keys) return;
    const group = idOf(keys);
    const base = draft[group]?.base ?? pick(saved, keys);
    const mine = { ...(draft[group]?.mine ?? base), [key]: value } as Partial<V>;
    const { [group]: _, ...rest } = draft;
    setDone(false);
    setProblem(null);
    const undone = same(mine, saved, keys);
    setDraft(undone ? rest : { ...rest, [group]: { base, mine } });
    if (undone && unsure.current) void load();
  }

  function discard() {
    setProblem(null);
    setDraft({});
    if (unsure.current) void load();
  }

  async function saveDraft(from: Draft<V>): Promise<boolean> {
    if (!owner || !saved || !canEdit || busy.current) return false;
    const wanted = Object.assign({}, saved, ...Object.values(from).map((e) => e.mine)) as V;
    const half = spec.groups.flat().find((k) => Number.isNaN(wanted[k]));
    const refusal = spec.check(wanted) ?? spec.checkChange?.(wanted, saved) ?? (half ? `${spec.labels[half]} is not a number yet.` : null);
    if (refusal) {
      setProblem(refusal);
      return false;
    }
    busy.current = true;
    setSaving(true);
    setProblem(null);
    setDone(false);
    try {
      return await write(owner.tenantId, from);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function read(tenant: string): Promise<V | null> {
    try {
      const { data, error } = await spec.load(tenant);
      return error ? null : data;
    } catch {
      return null;
    }
  }

  async function write(tenant: string, from: Draft<V>): Promise<boolean> {
    const finish = (now: V, left: Draft<V>) => {
      setSaved(now);
      setDraftState(left);
      if (owner) replaceDraft(owner, spec.id, from, Object.keys(left).length > 0 ? left : null);
    };
    const pending = (edits: Draft<V>, now: V): Draft<V> =>
      Object.fromEntries(Object.entries(edits).filter(([group, edit]) => !same(edit.mine, now, keysOf(group))));
    const asked = (now: V, left: Draft<V>) => {
      const list = clashesIn(left, now);
      if (list.length === 0) return false;
      finish(now, left);
      setClashes({ list, fresh: now });
      return true;
    };

    let now = await read(tenant);
    if (!now) {
      setProblem("Could not check the saved settings, so nothing was saved. Try again.");
      return false;
    }
    let left = pending(from, now);
    if (asked(now, left)) return false;

    const failed: Record<string, string> = {};
    for (const [group, edit] of Object.entries(left)) {
      const result = await writeGroup(tenant, edit.mine, edit.base);
      if (typeof result === "string") failed[group] = result;
      else now = result;
    }
    if (Object.keys(failed).length > 0) {
      const names = Object.keys(failed).map((group) => `${nameOf(group)} (${failed[group]})`).join("; ");
      left = Object.fromEntries(Object.entries(left).filter(([group]) => group in failed));
      const after = await read(tenant);
      if (!after) {
        unsure.current = true;
        finish(now, left);
        announceSaved();
        setProblem(`Not confirmed: ${names}`);
        return false;
      }
      now = after;
      left = pending(left, now);
      announceSaved();
      if (asked(now, left)) return false;
      if (Object.keys(left).length > 0) {
        finish(now, left);
        setProblem(`Not saved: ${Object.keys(left).map((group) => `${nameOf(group)} (${failed[group]})`).join("; ")}`);
        return false;
      }
    } else announceSaved();
    finish(now, {});
    setDone(true);
    return true;
  }

  function clashesIn(left: Draft<V>, now: V): Clash[] {
    return Object.entries(left)
      .filter(([group, edit]) => !same(edit.base, now, keysOf(group)))
      .flatMap(([group, edit]) =>
        keysOf(group)
          .filter((k) => !Object.is(now[k], edit.base[k]) || !Object.is(now[k], edit.mine[k]))
          .map((k) => ({
            group,
            name: spec.labels[k],
            theirs: spec.describe(k, now[k]),
            mine: spec.describe(k, edit.mine[k] as V[typeof k]),
          }))
      );
  }

  async function writeGroup(tenant: string, mine: Partial<V>, seen: Partial<V>): Promise<V | string> {
    try {
      const { data, error, status } = await spec.save(tenant, mine, seen);
      if (uncertain(status)) return "the connection was lost";
      if (error?.code === "PGRST116") return "nothing was changed";
      if (error || !data) return error?.message || "nothing was changed";
      return data;
    } catch {
      return "the connection was lost";
    }
  }

  function settle(keep: "mine" | "theirs") {
    if (!clashes) return Promise.resolve(false);
    const groups = new Set(clashes.list.map((c) => c.group));
    const next = Object.fromEntries(
      Object.entries(draft).flatMap(([group, edit]) => {
        if (!groups.has(group)) return [[group, edit]];
        return keep === "mine" ? [[group, { ...edit, base: pick(clashes.fresh, keysOf(group)) }]] : [];
      })
    ) as Draft<V>;
    setClashes(null);
    setDraft(next);
    return Object.keys(next).length > 0 ? saveDraft(next) : Promise.resolve(true);
  }

  return {
    status: failed ? ("failed" as const) : saved ? ("ready" as const) : ("loading" as const),
    values,
    set,
    canEdit,
    canEditKey,
    dirty,
    saving,
    problem,
    done,
    clashes: clashes?.list ?? null,
    settle,
    closeClashes: () => setClashes(null),
    save: () => saveDraft(draft),
    discard,
    retry: () => load(),
  };
}

export type SettingsFormModel = Omit<ReturnType<typeof useSettingsForm<object>>, "values" | "set" | "canEditKey">;
