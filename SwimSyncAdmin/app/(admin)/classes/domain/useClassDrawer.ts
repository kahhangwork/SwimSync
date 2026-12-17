import { useEffect, useState } from "react";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import * as repo from "../dao/classes.repo";
import * as rpc from "../dao/classes.rpc";
import type { ClassRow, Coach, ShadowAssignment } from "../types";

export function useClassDrawer(coaches: Coach[]) {
  const [drawerClass, setDrawerClass] = useState<ClassRow | null>(null);
  const [shadows, setShadows] = useState<ShadowAssignment[]>([]);
  const [shadowPick, setShadowPick] = useState("");
  const [shadowFrom, setShadowFrom] = useState("");
  const [shadowBusy, setShadowBusy] = useState(false);
  const [shadowError, setShadowError] = useState<string | null>(null);

  const loadShadows = useGuardedLoad(async (isStale) => {
    setShadowError(null);
    if (!drawerClass) {
      setShadows([]);
      setShadowPick("");
      setShadowFrom("");
      return;
    }
    const { data, error } = await repo.loadShadows(drawerClass.id);
    if (isStale()) return;

    if (error) {
      setShadowError(error.message);
      setShadows([]);
      return;
    }
    setShadows(
      (data ?? []).map((r) => ({
        id: r.id,
        coach_id: r.coach_id,
        coach_name:
          coaches.find((c) => c.id === r.coach_id)?.full_name ?? "Unknown coach",
        effective_from: r.effective_from,
        effective_to: r.effective_to,
      }))
    );
  });

  useEffect(() => {
    void loadShadows();
  }, [drawerClass?.id, coaches.length]);

  async function handleAssignShadow() {
    if (!drawerClass || !shadowPick) {
      setShadowError("Choose a coach first.");
      return;
    }
    setShadowBusy(true);
    setShadowError(null);
    const { error } = await rpc.assignClassShadow({
      p_class_id: drawerClass.id,
      p_coach_id: shadowPick,
      p_effective_from: shadowFrom || null,
    });
    if (error) {
      setShadowBusy(false);
      setShadowError(error.message);
      return;
    }
    setShadowPick("");
    setShadowFrom("");
    await loadShadows();
    setShadowBusy(false);
  }

  async function handleEndShadow(coachId: string) {
    if (!drawerClass) return;
    setShadowBusy(true);
    setShadowError(null);
    const { error } = await rpc.endClassShadow({
      p_class_id: drawerClass.id,
      p_coach_id: coachId,
      p_effective_to: null,
    });
    if (error) {
      setShadowBusy(false);
      setShadowError(error.message);
      return;
    }
    await loadShadows();
    setShadowBusy(false);
  }

  return {
    drawerClass,
    setDrawerClass,
    shadows,
    shadowPick,
    setShadowPick,
    shadowFrom,
    setShadowFrom,
    shadowBusy,
    shadowError,
    handleAssignShadow,
    handleEndShadow,
  };
}
