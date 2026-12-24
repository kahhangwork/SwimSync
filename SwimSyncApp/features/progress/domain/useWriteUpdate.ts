import { useRef, useState } from "react";
import { confirmAction } from "@/lib/confirm";
import { useAppStore } from "@/store/useAppStore";
import { changeUpdate, deleteUpdate, writeUpdate } from "../dao/progress.rpc";
import type { WritingBox } from "../types";
import { boxWords, tooLongBy, whyNotSaved } from "./writing";
import { newSaveKey } from "./saveKey";

type Done = { said: string } | { error: { code?: string; message: string } };

async function send(box: WritingBox, saveKey: string, words: string): Promise<Done> {
  if (box.change) {
    const { error } = await changeUpdate(box.change.id, box.change.version, words);
    return error ? { error } : { said: "Changes saved" };
  }
  const { data, error } = await writeUpdate(saveKey, box.child.id, words);
  if (error) return { error };
  return { said: data?.[0]?.update_status === "shared" ? `Shared with ${box.child.firstName}'s parents` : "Sent to the school" };
}

async function remove(change: NonNullable<WritingBox["change"]>): Promise<Done> {
  const { error } = await deleteUpdate(change.id, change.version);
  return error ? { error } : { said: "Update deleted" };
}

export function useWriteUpdate(p: { box: WritingBox; onRefresh: () => Promise<void>; onClose: () => void }) {
  const { box, onRefresh, onClose } = p;
  const showToast = useAppStore((s) => s.showToast);
  const [saveKey] = useState(newSaveKey);
  const [words, setWords] = useState(box.change?.words ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const working = useRef(false);
  const unsure = useRef(false);

  const typed = words.trim();
  const touched = typed !== (box.change?.words ?? "");
  const over = tooLongBy(typed);

  async function run(work: () => Promise<Done>): Promise<void> {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setProblem(null);
    const done = await work();
    working.current = false;
    setBusy(false);
    if ("said" in done) {
      showToast(done.said, "success");
      onClose();
      await onRefresh();
      return;
    }
    unsure.current = true;
    const { message, reload } = whyNotSaved(done.error);
    setProblem(message);
    if (reload) await onRefresh();
  }

  async function leave(): Promise<void> {
    onClose();
    if (unsure.current) await onRefresh();
  }

  return {
    ...boxWords(box),
    words,
    setWords,
    busy,
    problem,
    over,
    canSend: typed !== "" && touched && over === 0 && !busy,
    save: () => run(() => send(box, saveKey, typed)),
    remove: async () => {
      const { change } = box;
      if (change) await run(() => remove(change));
    },
    close: async () => {
      if (working.current) return;
      if (!touched) {
        await leave();
        return;
      }
      confirmAction("Leave without sending?", "Your words are not sent. Leave without sending?", leave, "Leave");
    },
  };
}
