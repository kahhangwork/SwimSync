import { useState } from "react";
import * as repo from "../dao/coaches.repo";
import type { RateTarget } from "../types";

export function useRateEditor(
  refresh: () => Promise<void>,
  setBusy: (b: boolean) => void,
  setMessage: (m: string | null) => void
) {
  const [rateFor, setRateFor] = useState<RateTarget | null>(null);
  const [rateAmount, setRateAmount] = useState("");
  const [rateUnit, setRateUnit] = useState("60");
  const [rateFrom, setRateFrom] = useState("");
  const [rateRole, setRateRole] = useState<"main" | "shadow">("main");

  function fill(target: RateTarget, role: "main" | "shadow") {
    const rate = role === "shadow"
      ? target.shadowRate ?? target.nextShadowRates[0]
      : target.rate ?? target.nextRates[0];
    setRateRole(role);
    setRateAmount(rate ? String(rate.amount) : "");
    setRateUnit(String(rate?.unit_minutes ?? 60));
  }

  function openRate(target: RateTarget) {
    setRateFor(target);
    fill(target, "main");
    setRateFrom("");
  }

  async function handleSaveRate(coachId: string) {
    if (rateAmount.trim() === "" || !rateFrom) {
      setMessage("Enter a rate amount and the date it takes effect.");
      return;
    }
    const amount = Number(rateAmount);
    const unit = Number(rateUnit);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(unit) || unit <= 0) {
      setMessage("Rate and minutes must both be greater than zero.");
      return;
    }
    if (Number(amount.toFixed(2)) !== amount) {
      setMessage("Use no more than 2 decimal places in the rate.");
      return;
    }
    setBusy(true);
    try {
      const { error, status } = await repo.insertCoachRate({
        coach_id: coachId,
        amount,
        unit_minutes: unit,
        effective_from: rateFrom,
        role: rateRole,
      });
      if (status === 0 || status === 408 || status >= 500) throw new Error("Unknown rate outcome");
      if (error) {
        setMessage(`Could not save rate: ${error.message}`);
        return;
      }
    } catch {
      setMessage("Connection lost. Reload to check the rate before trying again.");
      return;
    } finally {
      setBusy(false);
    }
    setRateFor(null);
    setRateAmount("");
    setRateFrom("");
    await refresh();
  }

  return {
    rateFor, openRate,
    closeRate: () => setRateFor(null),
    rateAmount, setRateAmount,
    rateUnit, setRateUnit,
    rateFrom, setRateFrom,
    rateRole,
    changeRole: (role: "main" | "shadow") => { if (rateFor) fill(rateFor, role); },
    handleSaveRate,
  };
}
