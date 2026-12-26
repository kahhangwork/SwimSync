"use client";

import { createContext, useContext } from "react";
import type { ReviewAction, ReviewArgs, ReviewResult } from "@/lib/lessonReview";

export type Review = (action: ReviewAction, args: ReviewArgs) => Promise<ReviewResult>;
export const cancelled = { confirmed: false, packageId: null, error: null, code: null };
export const Context = createContext<{ enabled: boolean; review: Review }>({ enabled: false, review: async () => cancelled });
export const useLessonReview = () => useContext(Context);
