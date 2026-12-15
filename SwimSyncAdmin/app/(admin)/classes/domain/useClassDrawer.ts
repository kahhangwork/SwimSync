import { useEffect, useState } from "react";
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

  useEffect(() => {
    if (drawerClass) loadShadows(drawerClass.id);
    else {
      setShadows([]);
      setShadowPick("");
      setShadowFrom("");
      setShadowError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerClass?.id, coaches.length]);

  async function loadShadows(classId: string) {
    setShadowError(null);
    const { data, error } = await repo.loadShadows(classId);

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
  }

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
    await loadShadows(drawerClass.id);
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
    await loadShadows(drawerClass.id);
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
