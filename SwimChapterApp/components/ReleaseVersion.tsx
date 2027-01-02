import React, { useCallback, useState } from "react";
import { AppState, Platform, Text } from "react-native";
import { useFocusEffect } from "expo-router";

export function ReleaseVersion({ build = process.env.EXPO_PUBLIC_BUILD_ID }) {
  const [live, setLive] = useState("…");
  useFocusEffect(
    useCallback(() => {
      if (!build) {
        setLive("unavailable");
        return;
      }
      const url = "https://admin.swimchapter.com/api/version";
      let cancel = loadVersion(url, setLive);
      function refresh() {
        cancel();
        cancel = loadVersion(url, setLive);
      }
      if (Platform.OS === "web") {
        window.addEventListener("focus", refresh);
        return () => {
          window.removeEventListener("focus", refresh);
          cancel();
        };
      }
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") refresh();
      });
      return () => {
        subscription.remove();
        cancel();
      };
    }, [build]),
  );
  return (
    <Text className="mt-4 text-center text-body-secondary text-ink-secondary">
      Live {live} · Build {build?.slice(0, 8) || "local"}
    </Text>
  );
}

function loadVersion(url: string, show: (value: string) => void) {
  const controller = new AbortController();
  let active = true;
  const timer = setTimeout(() => controller.abort(), 6000);
  async function read() {
    try {
      const result = await fetch(url, {
        signal: controller.signal,
        credentials: "omit",
      });
      const value = result.ok ? (await result.json()).version : null;
      if (active)
        show(
          typeof value === "string" && /^v\d+\.\d+\.\d+$/.test(value)
            ? value
            : "unavailable",
        );
    } catch {
      if (active) show("unavailable");
    } finally {
      clearTimeout(timer);
    }
  }
  void read();
  return () => {
    active = false;
    clearTimeout(timer);
    controller.abort();
  };
}
