import { unknownWriteOutcome } from "./wageRows";
import { useState } from "react";
import * as repo from "../dao/wages.repo";

export function useRateEditor(
  tenantId: string | null,
  loadCoaches: (tid: string) => Promise<void>,
  setBusy: (b: boolean) => void,
  setMessage: (m: string | null) => void
) {
  const [rateFor, setRateFor] = useState<string | null>(null);
  const [rateAmount, setRateAmount] = useState("");
  const [rateUnit, setRateUnit] = useState("60");
  const [rateFrom, setRateFrom] = useState("");
  const [rateRole, setRateRole] = useState<"main" | "shadow">("main");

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
    setBusy(true);
    try {
      const { error, status } = await repo.insertCoachRate({
        coach_id: coachId,
        amount,
        unit_minutes: unit,
        effective_from: rateFrom,
        role: rateRole,
      });
      if (unknownWriteOutcome(status)) throw new Error("Unknown rate outcome");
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
    if (tenantId) await loadCoaches(tenantId);
  }

  return {
    rateFor, setRateFor,
    rateAmount, setRateAmount,
    rateUnit, setRateUnit,
    rateFrom, setRateFrom,
    rateRole, setRateRole,
    handleSaveRate,
  };
}
