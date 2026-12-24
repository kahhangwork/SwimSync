import { loadLengths } from "../dao/classLengths.repo";
import { loadPrices } from "../dao/classPrices.repo";
import * as rpc from "../dao/classes.rpc";
import type { TermSource } from "./useTermChange";

export const PRICE: TermSource<number> = {
  read: async (classId) => {
    const { data, error } = await loadPrices(classId);
    return { data: data && data.map((r) => ({ from: r.effective_from, value: Number(r.price_per_lesson) })), error };
  },
  save: (classId, value, from, expected, until) =>
    rpc.setClassPrice({ p_class_id: classId, p_price: value, p_from: from, p_expected: expected, p_until: until }),
};

export const COACH: TermSource<string> = {
  read: async (classId) => {
    const { data, error } = await rpc.classCoachTerms(classId);
    return { data: data && data.map((r) => ({ from: r.effective_from, value: r.paid_coach_id })), error };
  },
  save: (classId, value, from, expected, until) =>
    rpc.setClassCoach({ p_class_id: classId, p_coach_id: value, p_from: from, p_expected: expected, p_until: until }),
};

export const LENGTH: TermSource<number> = {
  read: async (classId) => {
    const { data, error } = await loadLengths(classId);
    return { data: data && data.map((r) => ({ from: r.effective_from, value: r.minutes })), error };
  },
  save: (classId, value, from, expected, until) =>
    rpc.setClassLength({ p_class_id: classId, p_minutes: value, p_from: from, p_expected: expected, p_until: until }),
};
