
import { useState } from "react";
import * as rpc from "../dao/packages.rpc";
import type { BacklogRow } from "./backlogDraw";

export type Backlog = {
  packageId: string;
  packageName: string;
  rows: BacklogRow[];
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

  async function offer(packageId: string, packageName: string) {
    const { data, error } = await rpc.packageBacklogPreview(packageId);
    if (error) {
      setError(
        `${packageName} is active, but checking for lessons already marked since its start date failed (${error.message}). Any such lessons will bill as ad-hoc.`
      );
      return;
    }
    const rows = (data ?? []) as BacklogRow[];
    if (!rows.length) return;
    setBacklog({ packageId, packageName, rows, drawn: null, error: null, source: "activation" });
  }

  async function check(packageId: string, packageName: string) {
    if (checking) return;
    setChecking(packageId);
    setError(null);
    const { data, error } = await rpc.packageBacklogPreview(packageId);
    setChecking(null);
    if (error) {
      setError(
        `Checking ${packageName} for lessons already marked failed (${error.message}). Nothing was drawn.`
      );
      return;
    }
    const rows = (data ?? []) as BacklogRow[];
    setBacklog({ packageId, packageName, rows, drawn: null, error: null, source: "check" });
  }

  async function draw() {
    if (!backlog || drawing || backlog.drawn !== null) return;
    setDrawing(true);
    const { data, error } = await rpc.drawPackageBacklog(backlog.packageId);
    setDrawing(false);
    if (error) {
      setBacklog({ ...backlog, error: error.message });
      return;
    }
    setBacklog({ ...backlog, drawn: Number(data ?? 0), error: null });
    reload();
  }

  function dismiss() {
    setBacklog(null);
  }

  return { backlog, drawing, checking, offer, check, draw, dismiss };
}

export type BacklogDraw = ReturnType<typeof useBacklogDraw>;
