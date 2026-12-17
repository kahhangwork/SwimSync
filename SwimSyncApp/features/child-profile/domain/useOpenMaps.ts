import { useCallback } from "react";
import { Linking } from "react-native";
import { mapsUrl } from "@/lib/maps";
import { useAppStore } from "@/store/useAppStore";

export function useOpenMaps() {
  const showToast = useAppStore((s) => s.showToast);

  return useCallback(
    async (address: string) => {
      try {
        await Linking.openURL(mapsUrl(address));
      } catch {
        showToast("Could not open Maps. Long-press the address to copy it.", "error");
      }
    },
    [showToast]
  );
}
