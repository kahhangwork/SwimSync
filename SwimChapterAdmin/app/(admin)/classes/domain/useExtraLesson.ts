import { useState } from "react";
import * as rpc from "../dao/classes.rpc";
import type { ClassRow } from "../types";

export function useExtraLesson() {
  const [extraFor, setExtraFor] = useState<ClassRow | null>(null);
  const [extraDate, setExtraDate] = useState("");
  const [extraReason, setExtraReason] = useState("");
  const [extraSaving, setExtraSaving] = useState(false);
  const [extraError, setExtraError] = useState<string | null>(null);
  const [extraDone, setExtraDone] = useState<string | null>(null);

  function openExtra(cls: ClassRow) {
    setExtraFor(cls);
    setExtraDate("");
    setExtraReason("");
    setExtraError(null);
    setExtraDone(null);
  }

  async function handleScheduleExtra() {
    if (!extraFor) return;
    setExtraSaving(true);
    setExtraError(null);

    const { error } = await rpc.scheduleExtraLesson({
      p_class_id: extraFor.id,
      p_date: extraDate,
      p_reason: extraReason,
    });

    setExtraSaving(false);
    if (error) {
      setExtraError(error.message);
      return;
    }
    setExtraDone(extraDate);
    setExtraReason("");
    setExtraDate("");
  }

  return {
    extraFor,
    setExtraFor,
    extraDate,
    setExtraDate,
    extraReason,
    setExtraReason,
    extraSaving,
    extraError,
    extraDone,
    openExtra,
    handleScheduleExtra,
  };
}
