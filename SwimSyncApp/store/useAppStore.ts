import { create } from "zustand";
import type { UserRole } from "@/lib/database.overrides";

type Role = UserRole | null;

interface UserSession {
  id: string;
  email: string;
  role: Role;
  fullName: string;
}

export type PrivacyStep = "none" | "note" | "must_accept";

export type ToastType = "success" | "error" | "info";

interface ToastState {
  id: number;
  message: string;
  type: ToastType;
}

interface AppStore {
  session: UserSession | null;
  setSession: (session: UserSession | null) => void;
  clearSession: () => void;
  toast: ToastState | null;
  showToast: (message: string, type?: ToastType) => void;
  hideToast: () => void;
  lessonsToMark: number;
  setLessonsToMark: (n: number) => void;
  updatesDue: number;
  setUpdatesDue: (n: number) => void;
  paymentsDue: number;
  setPaymentsDue: (n: number) => void;
  privacyStep: PrivacyStep;
  setPrivacyStep: (step: PrivacyStep) => void;
}

export const useAppStore = create<AppStore>((set) => ({
  session: null,
  setSession: (session) => set({ session }),
  clearSession: () => set({ session: null, lessonsToMark: 0, updatesDue: 0, paymentsDue: 0, privacyStep: "none" }),
  toast: null,
  showToast: (message, type = "info") =>
    set({ toast: { id: Date.now(), message, type } }),
  hideToast: () => set({ toast: null }),
  lessonsToMark: 0,
  setLessonsToMark: (lessonsToMark) => set({ lessonsToMark }),
  updatesDue: 0,
  setUpdatesDue: (updatesDue) => set({ updatesDue }),
  paymentsDue: 0,
  setPaymentsDue: (paymentsDue) => set({ paymentsDue }),
  privacyStep: "none",
  setPrivacyStep: (privacyStep) => set({ privacyStep }),
}));
