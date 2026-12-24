import React, { useState } from "react";
import { Text, View } from "react-native";
import { Dialog } from "@/components/ui/Dialog";
import { NoteBox } from "@/components/ui/NoteBox";
import { Tag } from "@/components/ui/Tag";
import { formatSgd } from "@/lib/money";
import type { Bill, Family } from "../types";
import type { Sheets } from "../domain/useSheets";
import type { useBuy } from "../domain/useBuy";
import { dayMonth } from "../domain/format";
import { schoolOf } from "../domain/family";
import { Card, LinkText, Press, TABULAR } from "./bits";

type Buy = ReturnType<typeof useBuy>;

function BillCard(p: { bill: Bill; school: string | null; kind: string | null; onPay: () => void; onLessons: () => void; onCancel: () => void }) {
  const { bill: b, school, kind, onPay, onLessons, onCancel } = p;
  if (b.state === "waiting" || b.state === "free") {
    return (
      <Card testID={`bill-${b.id}`} className="mb-3">
        <View className="flex-row items-center gap-3">
          <View className="min-w-0 flex-1">
            <Text className="text-app-row font-semibold text-ink" style={TABULAR}>
              {b.kind === "invoice" ? `${formatSgd(b.amount)} for ${b.title}` : `${b.title}, ${formatSgd(b.amount)}`}
            </Text>
            <Text className="text-app-sub text-ink-secondary">
              {b.state === "free" ? "Nothing to pay." : "You said this is paid."} {b.kind === "invoice" ? "The school will confirm it." : "The lessons are ready to use once the school confirms it."}
            </Text>
            {kind ? <Text className="text-app-sub text-ink-secondary">{kind}</Text> : null}
            {b.noEnd ? <Text className="text-app-sub text-ink-secondary">No end date</Text> : null}
            {school || b.reference ? (
              <Text className="text-app-sub text-ink-secondary">{[school, b.reference].filter(Boolean).join(", ")}</Text>
            ) : null}
          </View>
          <Tag label="Waiting" tone="info" className="self-center" />
        </View>
        {b.kind === "package" ? <LinkText label="Cancel this package" onPress={onCancel} /> : <LinkText label="See each lesson" onPress={onLessons} />}
      </Card>
    );
  }
  return (
    <Card testID={`bill-${b.id}`} className="mb-3">
      {b.state === "lost" ? (
        <NoteBox
          tone="warning"
          title="The school hasn't received this payment"
          detail={'Check your bank app. Pay again, or press "I\'ve paid" again if the money was sent.'}
        />
      ) : null}
      <View className="flex-row items-center gap-3">
        <View className="min-w-0 flex-1">
          <Text className="text-app-sub text-ink-secondary">To pay</Text>
          <Text className="text-app-title font-semibold text-ink" style={TABULAR}>{formatSgd(b.amount)}</Text>
          <Text className="text-app-sub text-ink-secondary">{b.what}</Text>
          {kind ? <Text className="text-app-sub text-ink-secondary">{kind}</Text> : null}
          {b.noEnd ? <Text className="text-app-sub text-ink-secondary">No end date</Text> : null}
          {school ? <Text className="text-app-sub text-ink-secondary">{school}</Text> : null}
          {b.offered ? <Text className="text-app-sub text-ink-secondary">The school prepared this for you</Text> : null}
          {b.discount ? (
            <Text className="text-app-sub text-ink-secondary" style={TABULAR}>
              {formatSgd(b.discount.off)} off {formatSgd(b.discount.from)} for a referral
            </Text>
          ) : null}
          {b.due ? (
            <Text className={`text-app-sub ${b.overdue ? "font-semibold text-status-danger-text" : "text-ink-secondary"}`}>
              {b.overdue ? "Overdue. It was due" : "Due"} {dayMonth(b.due)}
            </Text>
          ) : null}
        </View>
        <Press label="Pay" className="w-[112px]" onPress={onPay} />
      </View>
      {b.kind === "package" ? <LinkText label="Cancel this package" onPress={onCancel} /> : null}
    </Card>
  );
}

export function BillCards({ family, sheets, buy }: { family: Family; sheets: Sheets; buy: Buy }) {
  const [dropping, setDropping] = useState<Bill | null>(null);
  const several = family.schools.length > 1;
  const schoolName = (b: Bill) => (several ? (schoolOf(family, b.schoolId)?.name ?? null) : null);
  const kinds = new Set([...family.products, ...family.bills.filter((b) => b.kind === "package")].map((p) => p.category)).size > 1;
  const kindOf = (b: Bill) => (kinds && b.category ? `For ${b.category} classes` : null);
  return (
    <>
      {family.bills.map((b) => (
        <BillCard
          key={`${b.kind}:${b.id}`}
          bill={b}
          school={schoolName(b)}
          kind={kindOf(b)}
          onPay={() => sheets.show({ kind: "pay", bill: b.kind, id: b.id })}
          onLessons={() => sheets.show({ kind: "invoice", id: b.id })}
          onCancel={() => setDropping(b)}
        />
      ))}
      {dropping ? (
        <Dialog
          title="Cancel this package?"
          yes="Yes, cancel it"
          no="Keep it"
          busy={buy.saving}
          onNo={() => setDropping(null)}
          onYes={async () => {
            await buy.cancel(dropping.id, dropping.state === "waiting");
            setDropping(null);
          }}
        >
          <Text className="text-app-row text-ink">
            {[dropping.what, kindOf(dropping), formatSgd(dropping.amount), schoolName(dropping), dropping.reference].filter(Boolean).join(", ")}.{" "}
            {dropping.state === "waiting" ? "You said this is paid. Cancel it only if you have not sent the money. " : ""}
            {dropping.offered ? "To get it back, ask the school to prepare it again." : "You can order it again at any time."}
          </Text>
        </Dialog>
      ) : null}
    </>
  );
}
