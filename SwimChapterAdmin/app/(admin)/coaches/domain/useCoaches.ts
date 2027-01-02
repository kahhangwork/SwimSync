
import { contactNumber, phoneError } from "@/lib/contactPhone";
import { useRef, useState } from "react";
import { todayInSg } from "@/lib/lessonDates";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { useServerTable } from "@/components/useServerTable";
import { completeTable } from "@/lib/tableQuery";
import type { CoachColumn, CoachQuery, CoachRow } from "../types";
import * as repo from "../dao/coaches.repo";
import * as api from "../dao/coaches.api";
import {
  unmarkedOverrideLessons,
  type UnmarkedOverrideLesson,
} from "./coachDisableImpact";
import { replacementOptions, toOverrideSessions } from "./coachesRows";

const initial: CoachQuery = {
  search: "", searchField: "all", filters: {}, sort: { key: "full_name", dir: "asc" }, offset: 0, limit: 50,
};

export function useCoaches() {
  const list = useServerTable<CoachRow, CoachColumn, CoachColumn, "all">(
    initial, repo.fetchCoachPage, repo.fetchCoachChoices,
  );
  const [replacements, setReplacements] = useState<CoachRow[]>([]);
  const [replacementError, setReplacementError] = useState<string | null>(null);
  const [replacementLoading, setReplacementLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  const [disableModal, setDisableTarget] = useState<CoachRow | null>(null);
  const [replacementId, setReplacementId] = useState("");
  const [impact, setImpact] = useState<UnmarkedOverrideLesson[] | null>(null);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [reactivateModal, setReactivateModal] = useState<CoachRow | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const saving = useRef(false);
  const [actionBusy, setActionBusy] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [createWarning, setCreateWarning] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  async function handleCreate() {
    if (!name || !email || !password) {
      setCreateError("Name, email and password are required.");
      return;
    }
    if (phone.trim() && !contactNumber(phone)) return setCreateError(phoneError);
    setCreating(true);
    setCreateError(null);

    const { ok, json } = await api.createCoach({ name, email, phone, password });
    if (!ok && !json.accountCreated) {
      setCreateError(json.error ?? "Failed to create coach.");
      setCreating(false);
      return;
    }

    setCreateWarning(json.phoneSaved === false ? name.trim() + " — " + json.error : null);
    setCreating(false);
    setShowCreate(false);
    setName("");
    setEmail("");
    setPhone("");
    setPassword("");
    list.reload();
  }

  function setDisableModal(coach: CoachRow | null) {
    setDisableTarget(coach);
    setReplacementId("");
    setActionError(null);
    setImpact(null);
    setImpactError(null);
    setReplacements([]);
    setReplacementError(null);
    setReplacementLoading(!!coach?.class_titles.length);
    void loadReplacements(coach);
    void loadImpact(coach);
  }

  const loadReplacements = useGuardedLoad(async (isStale, coach: CoachRow | null) => {
    if (!coach?.class_titles.length) return;
    try {
      const rows = await completeTable(
        (offset, limit) => repo.fetchCoachPage({ ...initial, offset, limit, filters: { status: ["active"] } }),
        row => row.id,
        () => !isStale(),
      );
      if (!isStale()) setReplacements(replacementOptions(rows, coach.id));
    } catch {
      if (!isStale()) setReplacementError("Could not load replacement coaches.");
    } finally {
      if (!isStale()) setReplacementLoading(false);
    }
  });

  const loadImpact = useGuardedLoad(async (isStale, coach: CoachRow | null) => {
    if (!coach) return;
    try {
      const scRes = await repo.loadSessionCoaches(coach.id);
      if (isStale()) return;
      if (scRes.error) throw scRes.error;

      const today = todayInSg();
      const sessions = toOverrideSessions(scRes.data ?? [], today);

      if (sessions.length === 0) {
        setImpact([]);
        return;
      }

      const classIds = [...new Set(sessions.map((s) => s.class_id))];
      const sessionIds = sessions.map((s) => s.id);
      const dates = [...new Set(sessions.map((s) => s.session_date))];

      const [enrRes, attRes, triRes, mkRes] = await Promise.all([
        repo.loadEnrolments(classIds),
        repo.loadAttendance(sessionIds),
        repo.loadTrials(classIds, dates),
        repo.loadMakeups(classIds, dates),
      ]);
      if (enrRes.error) throw enrRes.error;
      if (attRes.error) throw attRes.error;
      if (triRes.error) throw triRes.error;
      if (mkRes.error) throw mkRes.error;

      if (isStale()) return;
      setImpact(
        unmarkedOverrideLessons(
          sessions,
          enrRes.data ?? [],
          attRes.data ?? [],
          [...(triRes.data ?? []), ...(mkRes.data ?? [])],
          today
        )
      );
    } catch (e) {
      if (isStale()) return;
      setImpactError(
        e instanceof Error && e.message ? e.message : "could not read the marking backlog"
      );
    }
  });

  async function handleDisable() {
    if (!disableModal || saving.current || impact === null || impactError) return;
    if (disableModal.class_titles.length && (
      replacementLoading || replacementError || !replacements.some(row => row.id === replacementId)
    )) return;
    saving.current = true;
    setActionBusy(true);
    setActionError(null);

    try {
      const { ok, json } = await api.disableCoach(
        disableModal.id,
        replacementId || null
      );
      if (!ok) {
        setActionError(json.error ?? "Failed to disable the coach.");
        return;
      }
      setDisableModal(null);
      list.reload();
    } catch {
      setActionError("Failed to disable the coach.");
    } finally {
      saving.current = false;
      setActionBusy(false);
    }
  }

  async function handleReactivate() {
    if (!reactivateModal || saving.current) return;
    saving.current = true;
    setActionBusy(true);
    setActionError(null);

    try {
      const { ok, json } = await api.reactivateCoach(reactivateModal.id);
      if (!ok) {
        setActionError(json.error ?? "Failed to reactivate the coach.");
        return;
      }
      setReactivateModal(null);
      list.reload();
    } catch {
      setActionError("Failed to reactivate the coach.");
    } finally {
      saving.current = false;
      setActionBusy(false);
    }
  }

  function openCreate() {
    setCreateWarning(null);
    setName("");
    setEmail("");
    setPhone("");
    setPassword("");
    setCreateError(null);
    setShowCreate(true);
  }

  function openReactivate(coach: CoachRow) {
    setActionError(null);
    setReactivateModal(coach);
  }

  return {
    list,
    replacementError,
    replacementLoading,
    showCreate,
    setShowCreate,
    disableModal,
    setDisableModal,
    replacementId,
    setReplacementId,
    impact,
    impactError,
    reactivateModal,
    setReactivateModal,
    actionError,
    actionBusy,
    name,
    setName,
    email,
    setEmail,
    phone,
    setPhone,
    password,
    setPassword,
    creating,
    createError,
    createWarning,
    handleCreate,
    openDisable: setDisableModal,
    retryDisableChecks: () => { if (disableModal && !saving.current) setDisableModal(disableModal); },
    handleDisable,
    handleReactivate,
    openCreate,
    openReactivate,
    replacementOptions: replacements,
  };
}
