import { Button } from "@/components/Button";
import { PastBookings } from "@/components/PastBookings";
import type { TrialsState } from "../domain/useTrials";

export function PastUnmarkedPanel({ t }: { t: TrialsState }) {
  return (
    <PastBookings
      testId="trials-past"
      title={t.past.length === 1 ? "1 trial still needs marking" : `${t.past.length} trials still need marking`}
      text="The month can't be billed until these are marked. If the trial never happened, cancel the booking."
      rows={t.past}
      cancelling={t.cancelling}
      onCancel={t.handleCancel}
      action={(b) => (
        <Button size="sm" variant="outline" onClick={() => t.openConvert(b)}>
          Convert to enrolled
        </Button>
      )}
    />
  );
}
