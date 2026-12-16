
export type ClassRate = {
  class_id: string;
  price_per_lesson: number | string;
  paid_coach_id: string;
  effective_from: string;
};

export type ResolvedRate = {
  price: number;
  paidCoachId: string;
};

export function rateOn(
  rates: readonly ClassRate[],
  classId: string,
  date: string,
  classTitle = classId,
): ResolvedRate {
  let best: ClassRate | undefined;

  for (const r of rates) {
    if (r.class_id !== classId) continue;
    if (r.effective_from > date) continue;
    if (!best || r.effective_from > best.effective_from) best = r;
  }

  if (!best) {
    throw new Error(
      `No class rate in force for "${classTitle}" on ${date}. Every class must ` +
        `have a floor-dated class_rates row; this one does not, so the lesson ` +
        `cannot be priced. Refusing to bill rather than guess an amount.`,
    );
  }

  const price = Number(best.price_per_lesson);
  if (!Number.isFinite(price)) {
    throw new Error(
      `Class rate for "${classTitle}" on ${date} is not a finite number ` +
        `(got ${JSON.stringify(best.price_per_lesson)}).`,
    );
  }

  return { price, paidCoachId: best.paid_coach_id };
}
