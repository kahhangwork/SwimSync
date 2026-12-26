import React from "react";
import { Text, View } from "react-native";
import { formatSgd } from "@/lib/money";
import type { Child, Family } from "../types";
import { packsFor } from "../domain/packsFor";
import { fullDate, lessonCount } from "../domain/format";
import { Beads, TABULAR } from "./bits";

export function PackLeft({ family, child, wide = false }: { family: Family; child: Child; wide?: boolean }) {
  const { packs, priced } = packsFor(family, child);
  const [first, ...others] = packs;
  const more = others.reduce((n, p) => n + p.left, 0);
  const ended = family.billing === "active" && priced.some((cls) => family.packs.some((p) =>
    p.schoolId === child.schoolId && (!p.childId || p.childId === child.id) && (!p.categoryId || p.categoryId === cls.categoryId) &&
    (!p.startsOn || p.startsOn <= family.today) && (p.left === 0 || (p.endsOn && p.endsOn < family.today))));
  return (
    <>
      {first ? (
        <>
          <View className="flex-row items-center gap-3">
            <Text className="min-w-0 flex-1 text-app-row text-ink">
              <Text className="font-semibold">{first.left} of {first.count}</Text> lessons left
            </Text>
            {!wide && first.endsOn ? <Text className="text-app-sub text-ink-secondary">Use by {fullDate(first.endsOn)}</Text> : null}
          </View>
          <Beads left={first.left} all={first.count} />
          {wide && first.endsOn ? <Text className="text-app-sub text-ink-secondary">Use by {fullDate(first.endsOn)}</Text> : null}
          {first.childId === null ? <Text className="text-app-sub text-ink-secondary">Shared by all your children</Text> : null}
          {more > 0 ? (
            <Text className="mb-1.5 text-app-row text-ink">
              Plus <Text className="font-semibold">{lessonCount(more)}</Text> in {others.length === 1 ? "a second package" : `${others.length} more packages`}
            </Text>
          ) : null}
        </>
      ) : null}
      {priced.map((c) => (
        <View key={c.id} className="mb-2 flex-row items-center gap-3">
          <Text className="min-w-0 flex-1 text-app-row text-ink" style={TABULAR}>
            {c.price ? <><Text className="font-semibold">{formatSgd(c.price)}</Text> a lesson</> : "Ask the school for the price"}
            {child.classes.length > 1 ? `, ${c.title}` : ""}
            {wide ? ", billed each month" : ""}
          </Text>
          {wide ? null : <Text className="text-app-sub text-ink-secondary">Billed each month</Text>}
        </View>
      ))}
      {ended && (
        <Text className="text-app-sub text-ink-secondary">{child.name}’s place stays reserved. Contact the school to stop lessons.</Text>
      )}
    </>
  );
}
