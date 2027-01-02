import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DisableCoachModal } from "./DisableCoachModal";

type Props = Parameters<typeof DisableCoachModal>[0];

it.each([[["Dolphins"], true], [[], false]])("with classes %j to hand over, says to calculate pay again: %s", (class_titles, says) => {
  render(<DisableCoachModal disableModal={{ id: "k1", full_name: "Ann", class_titles } as unknown as Props["disableModal"]}
    onClose={vi.fn()} replacementId="" setReplacementId={vi.fn()} replacementOptions={[]} replacementError={null} replacementLoading={false}
    impact={[]} impactError={null} actionError={null} actionBusy={false} handleDisable={vi.fn()} onRetry={vi.fn()} />);
  expect(!!screen.queryByText("If coach pay was already calculated for this month, calculate it again afterwards.")).toBe(says);
});
