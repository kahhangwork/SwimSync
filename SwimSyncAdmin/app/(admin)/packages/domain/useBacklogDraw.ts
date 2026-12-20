
import { useRef, useState } from "react";
import * as rpc from "../dao/packages.rpc";
import { fetchBacklogPage } from "../dao/backlogPage.rpc";
import { initialBacklogQuery, type BacklogPage } from "./backlogDraw";

export type Backlog = {
  packageId: string;
  packageName: string;
  initialPage: BacklogPage;
  drawn: number | null;
  error: string | null;
  source: "activation" | "check";
};

type Shared = {
  setError: (e: string | null) => void;
  reload: () => void;
};

export function useBacklogDraw({ setError, reload }: Shared) {
  const [backlog, setBacklog] = useState<Backlog | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);

  const saving = useRef(false);
  type Request = Pick<Backlog, "packageId" | "packageName" | "source">;
  const queue = useRef<Request[]>([]);
  const active = useRef<Request | null>(null);

  async function next() {
    while (!active.current && queue.current.length) {
      const request = queue.current.shift()!;
      active.current = request;
      const { packageId, packageName, source } = request;
      setChecking(packageId);
      try {
        const initialPage = await fetchBacklogPage(packageId, initialBacklogQuery);
        if (source === "check" || initialPage.scopeTotal > 0) {
          setBacklog({ ...request, initialPage, drawn: null, error: null });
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
    queue.current.push({ packageId, packageName, source: "activation" });
    return next();
  }

  async function check(packageId: string, packageName: string) {
    if (active.current || saving.current) return;
    setError(null);
    queue.current.push({ packageId, packageName, source: "check" });
    await next();
  }

  async function draw() {
    if (!backlog?.initialPage.scopeTotal || saving.current || backlog.drawn !== null) return;
    saving.current = true;
    setDrawing(true);
    try {
      const { data, error } = await rpc.drawPackageBacklog(backlog.packageId);
      if (error) throw new Error(error.message);
      if (typeof data !== "number" || !Number.isSafeInteger(data) || data < 0) {
        throw new Error("Check the package balance before trying again.");
      }
      setBacklog({ ...backlog, drawn: data, error: null });
      reload();
    } catch (cause) {
      setBacklog({ ...backlog, error: cause instanceof Error ? cause.message : "Could not draw lessons." });
    } finally {
      saving.current = false;
      setDrawing(false);
    }
  }

  function dismiss() {
    if (saving.current || !backlog || active.current?.packageId !== backlog.packageId) return;
    active.current = null;
    setBacklog(null);
    if (queue.current.length) return next();
  }

  return { backlog, drawing, checking, offer, check, draw, dismiss };
}

export type BacklogDraw = ReturnType<typeof useBacklogDraw>;
