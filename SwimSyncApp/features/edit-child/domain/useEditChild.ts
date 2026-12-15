import { useCallback, useState } from "react";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useAppStore } from "@/store/useAppStore";
import { fetchChildForEdit, updateChild } from "../dao/editChild.repo";
import type { Enums } from "@/lib/database.overrides";

export function useEditChild() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [ready, setReady] = useState(false);

  const showToast = useAppStore((s) => s.showToast);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const { data } = await fetchChildForEdit(id);
        if (cancelled) return;
        if (!data) {
          setLoadError(true);
          setReady(true);
          return;
        }
        setName(data.full_name ?? "");
        setDob(data.date_of_birth ?? "");
        setGender(
          data.gender ? data.gender.charAt(0).toUpperCase() + data.gender.slice(1) : ""
        );
        setNotes(data.notes ?? "");
        setReady(true);
      })();
      return () => {
        cancelled = true;
      };
    }, [id])
  );

  async function handleSave() {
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

    setLoading(true);
    const { error } = await updateChild(id, {
      full_name: name.trim(),
      date_of_birth: dob.trim(),
      gender: gender.toLowerCase() as Enums<"gender_type">,
      notes: notes.trim() || null,
    });
    setLoading(false);

    if (error) {
      if (error.code === "23505") {
        showToast(
          `Another child called ${name.trim()} with that date of birth is already registered here.`,
          "error"
        );
        return;
      }
      if (error.code === "23514") {
        showToast(
          "That change isn't allowed here. Please contact your coach or school.",
          "error"
        );
        return;
      }
      showToast("Could not save changes. Please try again.", "error");
      return;
    }

    showToast(`${name.trim()}'s profile has been updated.`, "success");
    router.back();
  }

  return {
    name,
    setName,
    dob,
    setDob,
    gender,
    setGender,
    notes,
    setNotes,
    loading,
    loadError,
    ready,
    handleSave,
  };
}
