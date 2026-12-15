import { useEffect } from "react";
import { useLocalSearchParams } from "expo-router";
import type { Tab } from "../types";
import { tabFromParam } from "./tabParam";

export function useTabParam(setActiveTab: (t: Tab) => void) {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  useEffect(() => {
    const t = tabFromParam(tab);
    if (t) setActiveTab(t);
  }, [tab, setActiveTab]);
}
