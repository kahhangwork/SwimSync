import React from "react";
import { Text, View } from "react-native";
import { Icon } from "@/components/ui/Icon";
import { KeyValue } from "@/components/ui/ListRow";
import { formatSgd } from "@/lib/money";
import type { Child, Family } from "../types";
import { schoolOf } from "../domain/family";
import { productTotal } from "../domain/money";
import { lessonCount } from "../domain/format";
import { Card, SectionHead } from "./bits";

export function SettingUp({ family, child }: { family: Family; child: Child }) {
  const products = family.products.filter((p) => p.schoolId === child.schoolId);
  const steps = [
    { title: "Account made", done: true },
    { title: `${child.name} added`, done: true },
    { title: "School picks a class", done: false, sub: `Waiting for ${schoolOf(family, child.schoolId)?.name ?? "the school"}` },
    { title: "First lesson", done: false },
  ];
  return (
    <>
      <Card>
        <Text accessibilityRole="header" className="mb-3.5 text-app-section font-semibold text-ink">Where things are</Text>
        {steps.map((s, i) => (
          <View key={s.title} className="flex-row gap-3">
            <View className="items-center">
              <View
                accessibilityLabel={s.done ? "Done" : "Not yet"}
                className={`h-[26px] w-[26px] items-center justify-center rounded-full border-2 ${s.done ? "border-primary bg-primary" : "border-border-strong bg-surface"}`}
              >
                {s.done ? <Icon name="tick" size={16} color="#ffffff" /> : null}
              </View>
              {i < steps.length - 1 ? <View className="w-0.5 flex-1 bg-border" /> : null}
            </View>
            <View className="min-w-0 flex-1 pb-4">
              <Text className={`text-app-row text-ink ${s.sub ? "font-semibold" : ""}`}>{s.title}</Text>
              {s.sub ? <Text className="text-app-sub text-ink-secondary">{s.sub}</Text> : null}
            </View>
          </View>
        ))}
      </Card>
      {products.length > 0 ? (
        <>
          <SectionHead title="What packages cost" />
          <Card className="py-1.5">
            {products.map((p, i) => (
              <KeyValue key={p.id} name={lessonCount(p.count)} value={`${formatSgd(productTotal(p))}, ${formatSgd(p.rate)} each`} last={i === products.length - 1} />
            ))}
          </Card>
          <Text className="mt-2.5 text-app-sub text-ink-secondary">
            You&apos;ll see the price of a single lesson once {child.name} has a class.
          </Text>
        </>
      ) : null}
    </>
  );
}
