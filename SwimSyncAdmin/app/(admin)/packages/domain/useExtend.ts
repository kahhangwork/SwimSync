import { useRef, useState } from "react";
import * as repo from "../dao/packages.repo";
import * as rpc from "../dao/packages.rpc";
import { formatSgStamp, todayInSg } from "@/lib/lessonDates";
import { DMY } from "../constants";
import { planExtension, type ExtendMode } from "./extension";
import type { Purchase } from "../types";

type Shared = {
  setBusy: (b: boolean) => void;
  reload: () => void;
};

const unknownOutcome = (status: number) => status === 0 || status === 408 || status >= 500;

export type ExtendResult = { confirmed: boolean; chosenEnd: string; savedEnd: string | null; checkMarked: boolean };

async function readEnd(id: string) {
  try {
    const { data, error } = await repo.loadPackageEnd(id);
    return error ? null : data;
  } catch {
    return null;
  }
}

export function useExtend({ setBusy, reload }: Shared) {
  const [extending, setExtending] = useState<Purchase | null>(null);
  const [mode, setMode] = useState<ExtendMode>("weeks");
  const [extendWeeks, setExtendWeeks] = useState("1");
  const [extendDate, setExtendDate] = useState("");
  const [extendReason, setExtendReason] = useState("");
  const [extendError, setExtendError] = useState<string | null>(null);
  const [result, setResult] = useState<ExtendResult | null>(null);
  const saving = useRef(false);

  function openExtend(p: Purchase) {
    setMode("weeks");
    setExtendWeeks("1");
    setExtendDate("");
    setExtendReason("");
    setExtendError(null);
    setResult(null);
    setExtending(p);
  }

  function changing<Value>(set: (value: Value) => void) {
    return (value: Value) => {
      setExtendError(null);
      set(value);
    };
  }

  function closeExtend() {
    setExtending(null);
  }

  const plan = planExtension(extending?.expires_on ?? null, mode, extendWeeks, extendDate);

  async function save(target: Purchase) {
    if ("error" in plan) {
      setExtendError(plan.error);
      return;
    }
    const before = await readEnd(target.id);
    if (!before) {
      setExtendError("Could not check the current end date. Nothing was changed. Please try again.");
      return;
    }
    const current = before.expires_on;
    if (current !== target.expires_on) {
      setExtending({ ...target, expires_on: current });
      setExtendError(
        `The end date is now ${current ? formatSgStamp(current, DMY) : "not set"}, so nothing was changed. Check the new end date before extending.`
      );
      reload();
      return;
    }
    const checkMarked = !!current && current < todayInSg();
    const { error, status } = await Promise.resolve(rpc.extendPackage(target.id, plan.days, extendReason.trim()))
      .catch((cause: unknown) => ({ error: { message: String(cause) }, status: 0 }));
    if (error && unknownOutcome(status)) {
      setResult({ confirmed: false, chosenEnd: plan.end, savedEnd: null, checkMarked });
      reload();
      return;
    }
    if (error) {
      setExtendError(error.message?.trim() || "Could not extend that package.");
      return;
    }
    const after = await readEnd(target.id);
    setResult({
      confirmed: true,
      chosenEnd: plan.end,
      savedEnd: after?.expires_on ?? null,
      checkMarked,
    });
    reload();
  }

  async function submitExtend() {
    if (!extending || result || saving.current) return;
    saving.current = true;
    setBusy(true);
    setExtendError(null);
    try {
      await save(extending);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return {
    extending,
    closeExtend,
    mode,
    setMode: changing(setMode),
    extendWeeks,
    setExtendWeeks: changing(setExtendWeeks),
    extendDate,
    setExtendDate: changing(setExtendDate),
    extendReason,
    setExtendReason,
    extendError,
    plan,
    result,
    openExtend,
    submitExtend,
  };
}

export type ExtendForm = ReturnType<typeof useExtend>;
