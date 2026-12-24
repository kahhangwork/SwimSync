import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";

let asks = 0;
export const freshAsk = () => String(++asks);

export function useLessonFilter(people: readonly { id: string }[] | undefined) {
  const params = useLocalSearchParams<{ who?: string; seg?: string; at?: string }>();
  const [past, setPast] = useState(params.seg === "past");
  const [who, setWho] = useState<string | null>(params.who ?? null);

  useEffect(() => {
    if (params.seg) setPast(params.seg === "past");
    if (params.who) setWho(params.who);
  }, [params.seg, params.who, params.at]);

  const here = !people || people.some((c) => c.id === who);
  return { past, setPast, who: here ? who : null, setWho };
}
