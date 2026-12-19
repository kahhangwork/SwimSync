import { Table, Thead, Th, Tbody, Tr, Td } from "@/components/Table";
import { ListCount } from "@/components/ListCount";
import type { PageCount } from "@/components/usePageCount";
import { Button } from "@/components/Button";
import { StatusBadge } from "@/components/StatusBadge";
import { formatSgStamp } from "@/lib/lessonDates";
import { DMY } from "../constants";
import { canVoidReferral } from "../domain/referralRows";
import type { Referral } from "../types";

export function ReferralsSection({
  count,
  referrals,
  busy,
  onVoid,
}: {
  count?: PageCount;
  referrals: Referral[];
  busy: boolean;
  onVoid: (id: string) => void;
}) {
  return (
    <section className="mb-8">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4">
        <h2 className="text-headline font-semibold text-ink">Referrals</h2>
        <ListCount noun="referrals" total={count} />
      </div>
      {referrals.length === 0 ? (
        <p className="text-body text-ink-muted">No referrals yet.</p>
      ) : (
        <Table>
          <Thead>
            <Th>Referrer</Th><Th>Friend</Th><Th>Joined</Th><Th>Status</Th><Th>Converted</Th><Th>{""}</Th>
          </Thead>
          <Tbody>
            {referrals.map((r) => (
              <Tr key={r.id}>
                <Td className="font-medium text-ink">{r.referrer}</Td>
                <Td>{r.referee}</Td>
                <Td>{formatSgStamp(r.created_at, DMY)}</Td>
                <Td>
                  <StatusBadge status={r.status === "converted" ? "Converted"
                    : r.status === "void" ? `Void${r.void_reason ? ` · ${r.void_reason}` : ""}`
                    : "Pending"} />
                </Td>
                <Td>{r.converted_at ? formatSgStamp(r.converted_at, DMY) : "—"}</Td>
                <Td>
                  {canVoidReferral(r) && (
                    <Button variant="danger" size="sm" onClick={() => onVoid(r.id)} disabled={busy}>
                      Void referral
                    </Button>
                  )}
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      )}
    </section>
  );
}
