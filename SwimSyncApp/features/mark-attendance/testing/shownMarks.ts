import { within } from "@testing-library/react-native";

type Scope = Pick<ReturnType<typeof within>, "queryByText" | "getByTestId" | "queryByTestId">;

const WHOLE = { "rained out": "cancelled_rain", cancelled: "cancelled_coach" } as const;
const WORDS = { "Rained out": "cancelled_rain", Cancelled: "cancelled_coach", "Free trial": "trial_free", "Paid trial": "trial_paid" } as const;

export function shownMarks(scope: Scope, ids: string[]): Record<string, string | null> {
  const whole = (Object.keys(WHOLE) as (keyof typeof WHOLE)[]).find((w) => scope.queryByText(new RegExp(`^(?!Save).*: ${w}$`)));
  if (whole) return Object.fromEntries(ids.map((id) => [id, WHOLE[whole]]));
  return Object.fromEntries(
    ids
      .filter((id) => scope.queryByTestId(`child-row-${id}`) !== null)
      .map((id) => {
        const row = within(scope.getByTestId(`child-row-${id}`));
        const word = (Object.keys(WORDS) as (keyof typeof WORDS)[]).find((w) => row.queryByText(w));
        const pressed = (what: string) => row.queryByLabelText(new RegExp(`: ${what}$`))?.props.accessibilityState.selected === true;
        return [id, word ? WORDS[word] : pressed("Present") ? "present" : pressed("Absent") ? "absent" : null];
      })
  );
}
