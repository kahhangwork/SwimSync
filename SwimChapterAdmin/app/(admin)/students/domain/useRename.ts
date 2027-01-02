
import { useState } from "react";
import * as rpc from "../dao/students.rpc";
import type { StudentRow } from "../types";

export function useRename(reload: () => Promise<void>) {
  const [renameFor, setRenameFor] = useState<StudentRow | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  function openRename(student: StudentRow) {
    setRenameFor(student);
    setRenameName(student.full_name);
    setRenameError(null);
  }

  async function handleRename() {
    if (!renameFor) return;
    const name = renameName.trim();
    if (name === "") {
      setRenameError("Enter a name.");
      return;
    }
    setRenameBusy(true);
    setRenameError(null);
    const { error } = await rpc.renameStudent(renameFor.id, name);
    setRenameBusy(false);
    if (error) {
      setRenameError(error.message);
      return;
    }
    setRenameFor(null);
    await reload();
  }

  return {
    renameFor,
    renameName,
    setRenameName,
    renameBusy,
    renameError,
    openRename,
    close: () => setRenameFor(null),
    handleRename,
  };
}

export type RenameState = ReturnType<typeof useRename>;
