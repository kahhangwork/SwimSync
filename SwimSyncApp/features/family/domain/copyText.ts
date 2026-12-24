import { Platform } from "react-native";

export async function copyText(text: string): Promise<boolean> {
  if (Platform.OS !== "web" || typeof navigator === "undefined" || !navigator.clipboard) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function savePicture(dataUrl: string, name: string): boolean {
  if (Platform.OS !== "web" || typeof document === "undefined") return false;
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `${name}.png`;
  link.click();
  return true;
}
