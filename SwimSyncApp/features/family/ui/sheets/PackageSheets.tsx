import React from "react";
import { ActivityIndicator, Text } from "react-native";
import { KeyValue } from "@/components/ui/ListRow";
import { Sheet } from "@/components/ui/Sheet";
import { formatSgd } from "@/lib/money";
import type { Family, Pack, Payment } from "../../types";
import { usePackageUsage } from "../../domain/usePackageUsage";
import { packOwner } from "../../domain/costText";
import { fullDate, lessonCount, plural, shortDay } from "../../domain/format";
import { Problem } from "../bits";

const titleOf = (child: string | null) => packOwner(child).replace(/^y/, "Y");

export function UsedSheet({ pack, school, onClose }: { pack: Pack; school: string | null; onClose: () => void }) {
  const { rows, left, failed } = usePackageUsage(pack.id);
  const all = rows ?? [];
  const used = all.filter((r) => r.reversed_at === null);
  const evenly = used.every((r) => Number(r.amount) === pack.rate);
  const extra = [
    pack.holidayDays > 0 ? `${plural(pack.holidayDays, "day")} for public holidays` : null,
    pack.cancelDays > 0 ? `${plural(pack.cancelDays, "day")} for cancelled lessons` : null,
  ].filter(Boolean);
  return (
    <Sheet
      title={titleOf(pack.child)}
      sub={[pack.reference, `${lessonCount(pack.count)} for ${formatSgd(pack.total)}`, school].filter(Boolean).join(", ")}
      onClose={onClose}
    >
      {failed ? <Problem text="The lessons used could not be loaded. Close this and try again." /> : null}
      {!rows && !failed ? <ActivityIndicator color="#2563eb" className="my-6" accessibilityLabel="Loading" /> : null}
      {rows && all.length === 0 ? <Text className="mt-2 text-app-row text-ink-secondary">No lessons used yet.</Text> : null}
      {rows ? <KeyValue name="Lessons left today" value={`${left} of ${pack.count}`} last={all.length === 0} /> : null}
      {all.map((r, i) => (
        <KeyValue
          key={`${r.lesson_date}:${r.student_id}:${r.applied_at}`}
          name={[shortDay(r.lesson_date), pack.childId ? null : r.student_name, r.missed && r.reversed_at === null ? "missed without notice" : null].filter(Boolean).join(", ")}
          value={r.reversed_at !== null ? "Returned" : evenly ? "1 lesson" : formatSgd(r.amount)}
          struck={r.reversed_at !== null}
          last={i === all.length - 1}
        />
      ))}
      {extra.length > 0 ? <Text className="mt-2.5 text-app-sub text-ink-secondary">The last day includes {extra.join(" and ")}.</Text> : null}
    </Sheet>
  );
}

export function PaidPackageSheet({ family, payment: p, onClose }: { family: Family; payment: Payment; onClose: () => void }) {
  const pack = family.packs.find((k) => k.id === p.packageId);
  return (
    <Sheet title={p.title} sub={p.reference ?? undefined} onClose={onClose}>
      {pack ? <KeyValue name={`${lessonCount(pack.count)} at ${formatSgd(pack.rate)}`} value={formatSgd(pack.total)} /> : null}
      {pack && pack.total !== p.amount ? <KeyValue name="Referral discount" value="Taken off" /> : null}
      <KeyValue name="Total" value={formatSgd(p.amount)} />
      <KeyValue name="Paid" value={p.paidOn ? fullDate(p.paidOn) : "Yes"} last={!p.cancelled} />
      {p.cancelled ? <KeyValue name="Cancelled by the school" value={p.cancelledOn ? fullDate(p.cancelledOn) : "Yes"} last /> : null}
    </Sheet>
  );
}
