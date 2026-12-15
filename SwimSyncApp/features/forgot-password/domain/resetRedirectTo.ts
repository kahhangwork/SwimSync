import { Platform } from "react-native";
import * as Linking from "expo-linking";

export function resetRedirectTo(): string {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return window.location.origin + "/reset-password";
  }
  return Linking.createURL("/reset-password");
}
