import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { usePathname } from "expo-router";
import { NoteBox } from "@/components/ui/NoteBox";
import { cameFromOldAddress, MOVED_NOTE, newAddressFor } from "@/lib/movedAddress";

export function MovedNote() {
  return cameFromOldAddress ? <NoteBox tone="info" icon="chat" detail={MOVED_NOTE} /> : null;
}

export function MoveAfterPaymentPage() {
  const pathname = usePathname();
  const openedAt = useRef(pathname);

  useEffect(() => {
    if (Platform.OS !== "web" || !/^\/(invoice|package)\//.test(openedAt.current)) return;
    const moved = newAddressFor({ hostname: window.location.hostname, pathname });
    if (moved) window.location.replace(moved);
  }, [pathname]);

  return null;
}
