import { Linking } from "react-native";
import { useAppStore } from "@/store/useAppStore";
import { mapsUrl } from "@/lib/maps";

export function useOpenMaps() {
  const showToast = useAppStore((s) => s.showToast);
  return async (place: { address: string | null; location: string }) => {
    try {
      await Linking.openURL(mapsUrl(place.address?.trim() || place.location));
    } catch {
      showToast("Could not open the map.", "error");
    }
  };
}
