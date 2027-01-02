import { useCallback } from "react";
import { Linking } from "react-native";
import { PARENT_GUIDES_URL } from "@/lib/guides";
import { mapsUrl } from "@/lib/maps";
import { useAppStore } from "@/store/useAppStore";

export const whatsAppTo = (phone: string) => `https://wa.me/${phone.replace(/\D/g, "")}`;

export function useOpenLink() {
  const showToast = useAppStore((s) => s.showToast);

  const open = useCallback(
    async (url: string, problem: string) => {
      try {
        await Linking.openURL(url);
      } catch {
        showToast(problem, "error");
      }
    },
    [showToast]
  );

  return {
    maps: (address: string) => open(mapsUrl(address), "Maps could not be opened."),
    whatsApp: (phone: string) => open(whatsAppTo(phone), "WhatsApp could not be opened."),
    guides: () => open(PARENT_GUIDES_URL, "The guides could not be opened."),
    call: (phone: string) => open(`tel:${phone}`, "The call could not be started."),
  };
}
