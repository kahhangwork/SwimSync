import React from "react";
import { Text, View } from "react-native";
import { KeyValue, ListRow } from "@/components/ui/ListRow";
import { NoteBox } from "@/components/ui/NoteBox";
import { Tag } from "@/components/ui/Tag";
import { addDays } from "@/lib/scheduleWeek";
import { formatSgd } from "@/lib/money";
import type { Credit, Family, Pack } from "../types";
import { MISSED_LESSON } from "../constants";
import { appNotice, missPriceText } from "../domain/missText";
import type { Sheets } from "../domain/useSheets";
import type { useBuy } from "../domain/useBuy";
import { schoolOf } from "../domain/family";
import { productTotal } from "../domain/money";
import { needsRenewal, packsFor, priceRows } from "../domain/packsFor";
import { fullDate, lessonCount, markOf, monthName, shortDay } from "../domain/format";
import { BillCards } from "./BillCards";
import { Beads, Card, LinkText, SectionHead, TABULAR } from "./bits";

function creditLine(c: Credit, active: boolean): string {
  const day = c.date ? ` on ${shortDay(c.date)}` : "";
  if (c.was === "absent" && c.now === "absent") return `${c.child}'s missed lesson${day} is no longer charged.`;
  if (active && c.was === c.now) return `${c.child}’s lesson${day} was credited.`;
  const was = markOf(c.was).label.toLowerCase();
  return c.was === "present" && c.now !== "present"
    ? `${c.child} was marked present${day} by mistake.`
    : `${c.child}'s lesson${day} changed from ${was} to ${markOf(c.now).label.toLowerCase()}.`;
}

function CreditNotes({ family }: { family: Family }) {
  return (
    <>
      {family.schools
        .filter((s) => s.credit > 0)
        .map((s) => {
          const why = family.credits.filter((c) => c.schoolId === s.id);
          return (
            <NoteBox
              key={s.id}
              tone="success"
              title={`${formatSgd(s.credit)} comes off your next invoice${family.schools.length > 1 ? ` from ${s.name}` : ""}`}
              detail={`${why.map((c) => creditLine(c, family.billing === "active")).join(" ")}${why.length > 0 ? " " : ""}You don't need to do anything.`}
            />
          );
        })}
    </>
  );
}

function packDates(p: Pack, today: string): string {
  if (p.endsOn && p.endsOn < today) return `Ended ${fullDate(p.endsOn)}`;
  const ends = p.endsOn ? `Use by ${fullDate(p.endsOn)}` : "No end date";
  return p.startsOn && p.startsOn > today ? `Starts ${fullDate(p.startsOn)}. ${ends}` : ends;
}

function PackCard({ pack, about, today, onUsed, onStop }: { pack: Pack; about: string; today: string; onUsed: () => void; onStop?: (() => void) | null }) {
  return (
    <Card className="mb-3">
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        <Text className="flex-grow text-app-title font-semibold text-ink">
          {pack.left} <Text className="text-[16px] font-medium">of {lessonCount(pack.count)}</Text>
        </Text>
        <Tag label={pack.child ? `${pack.child} only` : "Shared"} tone="neutral" className="self-center" />
      </View>
      {about ? <Text className="text-app-sub text-ink-secondary">{about}</Text> : null}
      <Beads left={pack.left} all={pack.count} />
      <View className="flex-row items-center">
        <Text className="min-w-0 flex-1 text-app-sub text-ink-secondary">{packDates(pack, today)}</Text>
        <LinkText label="Lessons used" onPress={onUsed} />
      </View>
      {onStop !== undefined && (
        <>
          <Text className="text-app-sub text-ink-secondary">Your place stays reserved when the package ends. Lessons without coverage cost the individual rate.</Text>
          {onStop ? <LinkText label="Contact the school to stop lessons" onPress={onStop} />
            : <Text className="text-app-sub text-ink">Contact the school to stop lessons.</Text>}
        </>
      )}
    </Card>
  );
}

export function PaymentsBody({ family: f, sheets, buy }: { family: Family; sheets: Sheets; buy: ReturnType<typeof useBuy> }) {
  const prices = priceRows(f);
  const several = f.schools.length > 1;
  const rules = new Set(f.schools.map((s) => s.missHours));
  const absent = (rules.size > 1 ? f.schools : f.schools.slice(0, 1)).map((s) => ({
    id: s.id,
    name: rules.size > 1 ? `Absent, ${s.name}` : "Absent",
    cost: f.refreshing ? "Checking cost…" : f.billing === "unavailable" ? "Cost unavailable" : s.missHours === null ? MISSED_LESSON.cost :
      f.billing === "active" ? appNotice(s.missHours) : missPriceText(s.missHours),
  }));
  const nameOf = (id: string) => (several ? (schoolOf(f, id)?.name ?? null) : null);
  const kinds = new Set(f.products.map((p) => p.category)).size > 1;
  const oneChildSold = new Set(f.products.map((p) => p.oneChild)).size > 1;
  const invites = f.schools.filter((s) => s.referral);
  const thisMonth = monthName(f.today, f.today);
  const firstOfNext = `${addDays(`${f.today.slice(0, 7)}-28`, 4).slice(0, 7)}-01`;
  const inClass = f.children.filter((c) => c.classes.length > 0);
  const nothingYet = inClass.some((c) => packsFor(f, c).priced.length > 0)
    ? `${thisMonth}'s invoice comes in early ${monthName(firstOfNext, firstOfNext)}.`
    : inClass.length > 0
      ? "Lessons come out of your package."
      : f.past.length > 0
        ? "New bills show here."
        : "Your first invoice comes after the first month of lessons.";
  return (
    <>
      <CreditNotes family={f} />
      <BillCards family={f} sheets={sheets} buy={buy} />
      {f.bills.length === 0 ? (
        <Card>
          <Text className="text-app-row font-semibold text-ink">Nothing to pay</Text>
          <Text className="text-app-sub text-ink-secondary">{nothingYet}</Text>
        </Card>
      ) : null}

      {f.packs.length > 0 ? (
        <>
          <SectionHead title="Lessons left" afterCards={f.bills.length > 0} />
          {f.packs.map((p) => (
            <PackCard key={p.id} pack={p} about={[nameOf(p.schoolId), kinds && p.category ? `For ${p.category} classes` : null].filter(Boolean).join(". ")} today={f.today}
              onUsed={() => sheets.show({ kind: "used", id: p.id })}
              onStop={f.billing === "active" && needsRenewal(f, p)
                ? schoolOf(f, p.schoolId)?.phone ? () => sheets.show({ kind: "contact", schoolId: p.schoolId }) : null
                : undefined} />
          ))}
        </>
      ) : null}

      {prices.length > 0 ? (
        <>
          <SectionHead title="What lessons cost" afterCards={f.packs.length > 0} />
          <Card className="py-1.5">
            {prices.map((r) => (
              <KeyValue key={r.key} name={r.name} value={r.rate === null ? "Ask the school" : `${formatSgd(r.rate)} a lesson`} />
            ))}
            <KeyValue name="Rained out or cancelled" value="Free" />
            {absent.map((a, i) => (
              <KeyValue key={a.id} name={a.name} value={a.cost} last={i === absent.length - 1} />
            ))}
          </Card>
        </>
      ) : null}

      {f.products.length > 0 ? (
        <>
          <SectionHead title="Buy a package" />
          <Card className="py-1.5">
            {f.products.map((p, i) => (
              <ListRow
                key={p.id}
                title={`${lessonCount(p.count)}, ${formatSgd(productTotal(p))}`}
                lines={[
                  `${formatSgd(p.rate)} a lesson, ${p.noEnd ? "no end date" : `use within ${p.weeks} ${p.weeks === 1 ? "week" : "weeks"}`}`,
                  [
                    nameOf(p.schoolId),
                    kinds && p.category ? `For ${p.category} classes` : null,
                    oneChildSold ? (p.oneChild ? "For one child" : "For all your children") : null,
                  ].filter(Boolean).join(". "),
                ]}
                last={i === f.products.length - 1}
                onPress={() => sheets.show({ kind: "buy", id: p.id })}
              />
            ))}
          </Card>
        </>
      ) : null}

      {f.payments.length > 0 ? (
        <>
          <SectionHead title="Past payments" />
          <Card className="py-1.5">
            {f.payments.map((p, i) => (
              <ListRow
                key={p.key}
                title={p.title}
                lines={[[p.what, nameOf(p.schoolId)].filter(Boolean).join(", ")]}
                last={i === f.payments.length - 1}
                onPress={() =>
                  sheets.show(p.invoiceId ? { kind: "invoice", id: p.invoiceId } : { kind: "package", id: p.key })
                }
                end={
                  <View className="items-end">
                    <Text className="text-app-row font-semibold text-ink" style={TABULAR}>{formatSgd(p.amount)}</Text>
                    <Tag label={p.cancelled ? "Cancelled" : "Paid"} tone={p.cancelled ? "neutral" : "success"} className="self-end" />
                  </View>
                }
              />
            ))}
          </Card>
        </>
      ) : null}

      {invites.map((s) => (
        <Card key={s.id} className="mt-5 py-1.5">
          <ListRow
            icon="gift"
            title="Invite a friend"
            lines={[s.referral?.off ? `You both get ${s.referral.off}` : "Share your code", nameOf(s.id)]}
            last
            onPress={() => sheets.show({ kind: "invite", schoolId: s.id })}
          />
        </Card>
      ))}
    </>
  );
}
