import { useRef, useState } from "react";
import { useLessonReview } from "@/components/LessonReview";
import * as repo from "../dao/packages.repo";
import * as rpc from "../dao/packages.rpc";
import { fetchBacklogPage } from "../dao/backlogPage.rpc";
import { formatSgStamp } from "@/lib/lessonDates";
import { DMY } from "../constants";
import { initialBacklogQuery } from "./backlogDraw";
import { planExtension, type ExtendMode } from "./extension";
import { unknownOutcome } from "./saveOutcome";
import type { ExtensionQuestion } from "./useBacklogDraw";
import type { Purchase } from "../types";

type Shared = {
  setBusy: (b: boolean) => void;
  reload: () => void;
  onCovered: (question: ExtensionQuestion) => void;
};

export type ExtendResult = { seenEnd: string; chosenEnd: string; savedEnd: string | null; unchecked: boolean };

async function readEnd(id: string) {
  try {
    const { data, error } = await repo.loadPackageEnd(id);
    return error ? null : data;
  } catch {
    return null;
  }
}

export function useExtend({ setBusy, reload, onCovered }: Shared) {
  const { enabled, review } = useLessonReview();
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
    const seenEnd = target.expires_on;
    if ("error" in plan || !seenEnd) {
      setExtendError("error" in plan ? plan.error : "This package has no end date to extend.");
      return;
    }
    if (enabled) {
      const response = await review("extend", {
        package: target.id, seen_end: seenEnd, end: plan.end, reason: extendReason.trim(),
      });
      if (!response.confirmed) {
        if (response.code === "PK003") {
          reload();
          const now = await readEnd(target.id);
          if (now) setExtending({ ...target, expires_on: now.expires_on });
        }
        setExtendError(response.error);
        return;
      }
      closeExtend();
      reload();
      return;
    }
    const { data, error, status } = await Promise.resolve(
      rpc.extendPackageTo(target.id, seenEnd, plan.end, extendReason.trim())
    ).catch((cause: unknown) => ({ data: null, error: { message: String(cause), code: "" }, status: 0 }));
    if (error?.code === "PK003") {
      const now = await readEnd(target.id);
      if (now) setExtending({ ...target, expires_on: now.expires_on });
      setExtendError(error.message);
      reload();
      return;
    }
    const saved = { seenEnd, chosenEnd: plan.end };
    if (error && !unknownOutcome(status)) {
      setExtendError(error.message?.trim() || "Could not extend that package.");
      return;
    }
    reload();
    if (error || !data) {
      setResult({ ...saved, savedEnd: null, unchecked: true });
      return;
    }
    await checkLessons(target, { ...saved, savedEnd: data });
  }

  async function checkLessons(target: Purchase, saved: Omit<ExtendResult, "unchecked"> & { savedEnd: string }) {
    const window = { after: saved.seenEnd, through: saved.savedEnd };
    try {
      const initialPage = await fetchBacklogPage(target.id, window, initialBacklogQuery);
      if (initialPage.scopeTotal > 0) {
        setExtending(null);
        onCovered({ packageId: target.id, packageName: target.name, window, initialPage });
        return;
      }
      setResult({ ...saved, unchecked: false });
    } catch {
      setResult({ ...saved, unchecked: true });
    }
  }

  async function recheck(target: Purchase, last: ExtendResult) {
    if (last.savedEnd) return checkLessons(target, { ...last, savedEnd: last.savedEnd });
    const now = await readEnd(target.id);
    if (!now?.expires_on) return;
    reload();
    if (now.expires_on === last.chosenEnd) return checkLessons(target, { ...last, savedEnd: now.expires_on });
    setResult(null);
    setExtending({ ...target, expires_on: now.expires_on });
    setExtendError(`The package ends on ${formatSgStamp(now.expires_on, DMY)}. Look for your extension in the package's details before trying again.`);
  }

  async function whileBusy(work: () => Promise<void>) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setExtendError(null);
    try {
      await work();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function submitExtend() {
    if (extending && !result) await whileBusy(() => save(extending));
  }

  async function checkAgain() {
    if (extending && result?.unchecked) await whileBusy(() => recheck(extending, result));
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
    checkAgain,
  };
}

export type ExtendForm = ReturnType<typeof useExtend>;
