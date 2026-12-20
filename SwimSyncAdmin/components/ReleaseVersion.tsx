"use client";

import { useEffect, useState } from "react";

export function ReleaseVersion({ build = process.env.NEXT_PUBLIC_BUILD_ID }) {
  const [live, setLive] = useState("…");
  useEffect(() => {
    let cancel = () => {};
    function refresh() {
      cancel();
      cancel = loadVersion("/api/version", setLive);
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      cancel();
    };
  }, []);
  return (
    <p className="mt-1 px-3 text-xs text-ink-secondary">
      Live {live} · Build {build?.slice(0, 8) || "local"}
    </p>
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
