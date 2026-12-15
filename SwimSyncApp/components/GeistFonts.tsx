import { useEffect } from "react";
import { Platform } from "react-native";
import { Asset } from "expo-asset";
import * as Font from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { geistCss } from "@/lib/geistCss";

const WEIGHTS: ReadonlyArray<readonly [number, number]> = [
  [400, Geist_400Regular],
  [500, Geist_500Medium],
  [600, Geist_600SemiBold],
];

if (Platform.OS !== "web") {
  SplashScreen.preventAutoHideAsync().catch(() => {});
}

export default function GeistFonts() {
  useEffect(() => {
    if (Platform.OS === "web") {
      if (typeof document === "undefined" || document.getElementById("geist-fonts")) return;
      const style = document.createElement("style");
      style.id = "geist-fonts";
      style.textContent = geistCss(WEIGHTS.map(([w, mod]) => [w, Asset.fromModule(mod).uri]));
      document.head.appendChild(style);
      return;
    }

    let done = false;
    const hide = () => {
      if (done) return;
      done = true;
      SplashScreen.hideAsync().catch(() => {});
    };
    const timer = setTimeout(hide, 3000);
    Font.loadAsync({ Geist: Geist_400Regular, "Geist-Medium": Geist_500Medium, "Geist-SemiBold": Geist_600SemiBold })
      .catch(() => {})
      .finally(hide);
    return () => clearTimeout(timer);
  }, []);

  return null;
}
