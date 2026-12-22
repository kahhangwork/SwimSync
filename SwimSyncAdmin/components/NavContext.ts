"use client";

import { createContext, useContext } from "react";
import type { VisibleSection } from "@/lib/adminNav";

export type NavCounts = Record<string, number>;

export type NavState = { pathname: string; sections: VisibleSection[]; counts: NavCounts };

export const NavContext = createContext<NavState>({ pathname: "", sections: [], counts: {} });

export function useNav(): NavState {
  return useContext(NavContext);
}
