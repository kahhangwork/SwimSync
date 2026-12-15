import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
import type { ClaimCandidate } from "@/lib/claimCandidates";
import { fetchActiveJoinedTenants } from "../dao/addChild.repo";
import { addChildOrClaim } from "../dao/addChild.rpc";
import type { JoinedTenant } from "../types";
import type { JoinedTenantRow } from "../dao/addChild.repo";

export function useAddChild() {
  const [tenants, setTenants] = useState<JoinedTenant[] | null>(null);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);

  const [candidates, setCandidates] = useState<ClaimCandidate[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);

  const session = useAppStore((s) => s.session);
  const showToast = useAppStore((s) => s.showToast);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const { data } = await fetchActiveJoinedTenants();
        if (cancelled) return;

        const list: JoinedTenant[] = ((data ?? []) as JoinedTenantRow[])
          .map((r) => r.tenants)
          .filter(Boolean) as JoinedTenant[];
        setTenants(list);
        setTenantId((prev) => prev ?? (list.length === 1 ? list[0].id : null));
      })();
      return () => {
        cancelled = true;
      };
    }, [])
  );

  async function handleSave() {
    if (!tenantId) {
      showToast("Choose which coach or school this child is with.", "error");
      return;
    }
    if (!name.trim()) {
      showToast("Full name is required.", "error");
      return;
    }
    if (!dob.trim()) {
      showToast("Date of birth is required.", "error");
      return;
    }

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(dob.trim())) {
      showToast("Date of birth must be in YYYY-MM-DD format.", "error");
      return;
    }
    if (!gender) {
      showToast("Choose the child's gender.", "error");
      return;
    }

    setReviewing(true);
  }

  async function submit(
    mode: "check" | "claim_confirmed" | "claim_unsure" | "create_anyway",
    candidateId?: string
  ) {
    setLoading(true);
    setReviewing(false);

    const { data, error } = await addChildOrClaim({
      p_tenant_id: tenantId,
      p_full_name: name.trim(),
      p_date_of_birth: dob.trim(),
      p_gender: gender.toLowerCase(),
      p_notes: notes.trim() || null,
      p_mode: mode,
      p_candidate_id: candidateId ?? null,
    });

    setLoading(false);

    if (error) {
      if (error.code === "23505" && mode === "create_anyway") {
        showToast(
          `A child called ${name.trim()} with that date of birth is already registered here. If that IS the child your coach showed you, go back and choose "Yes, that's my child" — otherwise check the spelling or the date of birth.`,
          "error"
        );
        return;
      }
      showToast(
        error.code === "23505"
          ? error.message
          : error.message || "Failed to add your child. Please try again.",
        "error"
      );
      return;
    }

    const result = Array.isArray(data) ? data[0] : data;

    if (result?.outcome === "candidates") {
      setCandidates((result.candidates ?? []) as ClaimCandidate[]);
      setChosen(null);
      return;
    }

    if (result?.outcome === "pending" || result?.outcome === "already_pending") {
      setCandidates(null);
      showToast(
        result.outcome === "pending"
          ? "Sent to your coach to confirm. We'll add your child once they do."
          : "You've already asked about this child — your coach is still checking.",
        "success"
      );
      router.back();
      return;
    }

    setCandidates(null);
    showToast(
      `${name.trim()}'s profile has been created. The admin will assign them to a class shortly.`,
      "success"
    );
    router.back();
  }

  return {
    tenants,
    tenantId,
    setTenantId,
    name,
    setName,
    dob,
    setDob,
    gender,
    setGender,
    notes,
    setNotes,
    loading,
    candidates,
    setCandidates,
    chosen,
    setChosen,
    reviewing,
    setReviewing,
    handleSave,
    submit,
  };
}
