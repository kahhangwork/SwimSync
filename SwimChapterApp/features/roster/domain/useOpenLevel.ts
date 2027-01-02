import { useState } from "react";

export function useOpenLevel() {
  const [openLevelFor, setOpenLevelFor] = useState<string | null>(null);
  return { openLevelFor, setOpenLevelFor };
}
