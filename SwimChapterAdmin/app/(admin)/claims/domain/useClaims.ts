
import { useEffect, useState } from "react";
import { todayInSg } from "@/lib/lessonDates";
import { familyLessonsByParent } from "@/lib/packageCoverage";
import type { Claim } from "../types";
import * as rpc from "../dao/claims.rpc";
import { defaultClaimName, shouldApplyName, approveNotes } from "./claimNaming";
import { contestedStudentIds, partitionClaims } from "./claimsRows";

export function useClaims() {
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Claim | null>(null);
  const [nameChoice, setNameChoice] = useState("");
  const [showDecided, setShowDecided] = useState(false);
  const [pkgByParent, setPkgByParent] = useState<Map<string, number>>(new Map());

  useEffect(() => {
    if (!confirming) return;
    setNameChoice(
      defaultClaimName(
        confirming.certainty,
        confirming.claimed_name,
        confirming.student_name
      )
    );
  }, [confirming]);

  async function loadAll() {
    setLoading(true);
    const { data, error } = await rpc.listClaims();
    setLoadFailed(!!error);

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    setClaims((data ?? []) as Claim[]);
    setLoading(false);

    rpc.loadLiveBalances().then(({ data: live }) => {
      setPkgByParent(familyLessonsByParent(live ?? [], todayInSg()));
    });
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function approve(claim: Claim) {
    setBusy(claim.id);
    setError(null);
    const { data, error } = await rpc.approveClaim(claim.id);
    if (error) {
      setBusy(null);
      setConfirming(null);
      setError(error.message);
      return;
    }

    let renameError: string | null = null;
    if (shouldApplyName(nameChoice, claim.student_name)) {
      const { error: renameErr } = await rpc.renameStudent(
        claim.student_id,
        nameChoice.trim()
      );
      if (renameErr) renameError = renameErr.message;
    }

    setBusy(null);
    setConfirming(null);

    const r = Array.isArray(data) ? data[0] : data;
    const notes = approveNotes({
      studentName: claim.student_name,
      parentName: claim.parent_name,
      othersDeclined: r?.others_declined ?? 0,
      renameError,
    });
    if (notes.length) setError(notes.join(" "));
    await loadAll();
  }

  async function decline(claim: Claim) {
    setBusy(claim.id);
    setError(null);
    const { error } = await rpc.declineClaim(claim.id);
    setBusy(null);
    if (error) setError(error.message);
    await loadAll();
  }

  async function undo(claim: Claim) {
    setBusy(claim.id);
    setError(null);
    const { error } = await rpc.undoClaim(claim.id);
    setBusy(null);
    if (error) setError(error.message);
    await loadAll();
  }

  const { pending, decided } = partitionClaims(claims);
  const contested = contestedStudentIds(pending);

  return {
    loading,
    loadFailed,
    error,
    busy,
    confirming,
    setConfirming,
    nameChoice,
    setNameChoice,
    showDecided,
    setShowDecided,
    pkgByParent,
    approve,
    decline,
    undo,
    pending,
    decided,
    contested,
  };
}
