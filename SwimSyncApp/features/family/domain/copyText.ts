import { Platform } from "react-native";

export async function copyText(text: string): Promise<boolean> {
  try {
    if (Platform.OS !== "web") {
      const { setStringAsync } = require("expo-clipboard") as typeof import("expo-clipboard");
      return await setStringAsync(text);
    }
    if (typeof navigator === "undefined" || !navigator.clipboard) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export type Saved = "downloaded" | "in photos" | "refused" | "failed";

export async function savePicture(dataUrl: string, name: string): Promise<Saved> {
  try {
    if (Platform.OS !== "web") {
      const { Asset, requestPermissionsAsync } = require("expo-media-library") as typeof import("expo-media-library");
      const { File, Paths } = require("expo-file-system") as typeof import("expo-file-system");
      const { granted } = await requestPermissionsAsync(true);
      if (!granted) return "refused";
      const file = new File(Paths.cache, `${name}.png`);
      file.create({ overwrite: true });
      await file.write(dataUrl.split(",")[1], { encoding: "base64" });
      await Asset.create(file.uri);
      return "in photos";
    }
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${name}.png`;
    link.click();
    return "downloaded";
  } catch {
    return "failed";
  }
}
