"use client";


import { useState, type Dispatch, type SetStateAction } from "react";
import { cancelLesson, restoreLesson } from "../dao/lessonDetail.rpc";
import type { SaveMsg } from "../types";

export function useCancelLesson(classId: string, date: string, reload: () => void, setSaveMsg: Dispatch<SetStateAction<SaveMsg>>) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  async function doCancelLesson() {
    setCancelBusy(true);
    setCancelError(null);
    const { error } = await cancelLesson(classId, date, cancelReason);
    setCancelBusy(false);
    if (error) {
      setCancelError(error.message);
      return;
    }
    setCancelOpen(false);
    setCancelReason("");
    reload();
  }
  async function doRestoreLesson() {
    setCancelBusy(true);
    setSaveMsg(null);
    const { error } = await restoreLesson(classId, date);
    setCancelBusy(false);
    if (error) {
      setSaveMsg({ kind: "error", text: `Could not restore the lesson: ${error.message}` });
      return;
    }
    reload();
  }

  return {
    cancelOpen,
    setCancelOpen,
    cancelReason,
    setCancelReason,
    cancelBusy,
    cancelError,
    setCancelError,
    doCancelLesson,
    doRestoreLesson,
  };
}

export type CancelLessonState = ReturnType<typeof useCancelLesson>;
