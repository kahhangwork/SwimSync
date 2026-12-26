
import { useRef, useState } from "react";
import { useLessonReview } from "@/components/LessonReview";
import * as rpc from "../dao/packages.rpc";
import { fetchBacklogPage } from "../dao/backlogPage.rpc";
import { initialBacklogQuery, LESSONS_CHANGED, WHOLE_PACKAGE, type BacklogPage, type BacklogWindow } from "./backlogDraw";
import { unknownOutcome } from "./saveOutcome";

type Request = {
  packageId: string;
  packageName: string;
  source: "activation" | "check" | "extension";
  window: BacklogWindow;
  initialPage?: BacklogPage;
};

export type Backlog = Request & {
  initialPage: BacklogPage;
  version: number;
  drawn: number | null;
  error: string | null;
  stale: string | null;
};

export type ExtensionQuestion = {
  packageId: string;
  packageName: string;
  window: { after: string; through: string };
  initialPage: BacklogPage;
};

type Shared = {
  setError: (e: string | null) => void;
  reload: () => void;
};

const UNKNOWN_DRAW =
  "The connection failed while drawing, so these lessons may or may not have been drawn. Check again before drawing.";

export function useBacklogDraw({ setError, reload }: Shared) {
  const { enabled, review } = useLessonReview();
  const [backlog, setBacklog] = useState<Backlog | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);

  const saving = useRef(false);
  const queue = useRef<Request[]>([]);
  const active = useRef<Request | null>(null);

  async function next() {
    while (!active.current && queue.current.length) {
      const request = queue.current.shift()!;
      active.current = request;
      const { packageId, packageName, source, window } = request;
      setChecking(packageId);
      try {
        const initialPage = request.initialPage ?? await fetchBacklogPage(packageId, window, initialBacklogQuery);
        if (source === "check" || initialPage.scopeTotal > 0) {
          setBacklog({ ...request, initialPage, version: 0, drawn: null, error: null, stale: null });
          return;
        }
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : "Please try again";
        setError(source === "activation"
          ? `${packageName} is active, but checking for lessons already marked since its start date failed (${detail}). Any such lessons will bill as ad-hoc.`
          : `Checking ${packageName} for lessons already marked failed (${detail}). Nothing was drawn.`);
      } finally {
        setChecking(null);
      }
      active.current = null;
    }
  }

  function offer(packageId: string, packageName: string) {
    queue.current.push({ packageId, packageName, source: "activation", window: WHOLE_PACKAGE });
    return next();
  }

  async function check(packageId: string, packageName: string) {
    if (active.current || saving.current) return;
    setError(null);
    if (enabled) {
      setChecking(packageId);
      const result = await review("reconcile", { package: packageId });
      setChecking(null);
      if (result.confirmed) reload();
      else if (result.error) setError(result.error);
      return;
    }
    queue.current.push({ packageId, packageName, source: "check", window: WHOLE_PACKAGE });
    await next();
  }

  function askAfterExtending(question: ExtensionQuestion) {
    queue.current.push({ ...question, source: "extension" });
    return next();
  }

  async function whileSaving(work: () => Promise<void>) {
    saving.current = true;
    setDrawing(true);
    try {
      await work();
    } finally {
      saving.current = false;
      setDrawing(false);
    }
  }

  async function draw() {
    if (enabled || !backlog?.initialPage.scopeTotal || saving.current || backlog.drawn !== null || backlog.stale) return;
    const { packageId, window, initialPage } = backlog;
    await whileSaving(async () => {
      const { data, error, status } = await Promise.resolve(rpc.drawPreviewedLessons({
        p_package: packageId, p_after: window.after, p_through: window.through,
        p_fingerprint: initialPage.summary.fingerprint,
      })).catch(() => ({ data: null, error: { message: "", code: "" }, status: 0 }));
      if (error?.code === "PK004") {
        setBacklog({ ...backlog, error: null, stale: LESSONS_CHANGED });
        reload();
        return;
      }
      if (error && !unknownOutcome(status)) {
        setBacklog({ ...backlog, error: error.message?.trim() || "Could not draw lessons." });
        return;
      }
      if (error || typeof data !== "number" || !Number.isSafeInteger(data) || data < 0) {
        setBacklog({ ...backlog, error: null, stale: UNKNOWN_DRAW });
        reload();
        return;
      }
      setBacklog({ ...backlog, drawn: data, error: null });
      reload();
    });
  }

  async function recheck() {
    if (!backlog || saving.current || backlog.drawn !== null) return;
    const { packageId, window, version } = backlog;
    await whileSaving(async () => {
      try {
        const initialPage = await fetchBacklogPage(packageId, window, initialBacklogQuery);
        setBacklog({ ...backlog, initialPage, version: version + 1, error: null, stale: null });
        reload();
      } catch {
        setBacklog({ ...backlog, error: null, stale: "Could not check the lessons. Nothing was drawn by this check. Try again." });
      }
    });
  }

  function dismiss() {
    if (saving.current || !backlog || active.current?.packageId !== backlog.packageId) return;
    active.current = null;
    setBacklog(null);
    if (queue.current.length) return next();
  }

  return { backlog, drawing, checking, offer, check, askAfterExtending, draw, recheck, dismiss };
}

export type BacklogDraw = ReturnType<typeof useBacklogDraw>;
