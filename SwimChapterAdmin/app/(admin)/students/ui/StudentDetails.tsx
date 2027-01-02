import { useEffect, useState } from "react";
import { ageFromDob, formatSgStamp } from "@/lib/lessonDates";
import { contactNumber, displayPhone } from "@/lib/contactPhone";
import type { StudentCoverage } from "@/lib/packageCoverage";
import { hasNoEndDate, NO_END_DATE } from "@/lib/packageCoverage";
import { ClassName } from "@/components/ui/ClassName";
import { PaymentTagField } from "@/components/PaymentTagField";
import type { StudentRow } from "../types";
import type { ClassColourOf } from "../domain/useClassColours";
import { load } from "../domain/loadDetails";

export const tabs = ["Profile", "Family", "Swimming", "Account"] as const;
export type Tab = (typeof tabs)[number];
export type DetailProps = {
  tenant?: string | null;
  readOnly?: boolean;
  coverage?: StudentCoverage;
  showPackages?: boolean;
  packageLoading?: boolean;
  packageError?: boolean;
  classColour?: ClassColourOf;
  showTag?: boolean;
  editTag?: boolean;
  onTagSaved?: () => void;
};

function ContactNumber({ value }: { value: string | null }) {
  return (
    <>
      <p>{displayPhone(value) || "No phone recorded"}</p>
      {value && !contactNumber(value) && (
        <p className="text-status-warning-text">
          Verify this number and its country code before using it for matching or WhatsApp.
        </p>
      )}
    </>
  );
}

function date(value: string | null) {
  return value ? formatSgStamp(value, { day: "numeric", month: "short", year: "numeric" }) : "—";
}

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="space-y-2">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[7rem_1fr] gap-3">
          <dt className="text-ink-secondary">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StudentDetails(p: DetailProps & { student: StudentRow; tab: Tab }) {
  const { student: s, tenant, coverage: c, showTag = false } = p;
  const [details, set] = useState<Awaited<ReturnType<typeof load>>>();
  useEffect(() => {
    let current = true;
    if (tenant)
      load(tenant, s.id, showTag).then(
        (data) => {
          if (current) set(data);
        },
        () => {
          if (current) set(null);
        },
      );
    return () => {
      current = false;
    };
  }, [tenant, s.id, showTag]);
  if (!details)
    return (
      <p role="status">
        {details === null ? "Could not load student details. Reopen to retry." : "Loading details…"}
      </p>
    );
  const { child, grades, tag } = details;
  if (p.tab === "Profile")
    return (
      <Facts
        rows={[
          ["Date of birth", date(s.date_of_birth)],
          ["Age", ageFromDob(s.date_of_birth) ?? "—"],
          [
            "Gender",
            <span key="gender" className="capitalize">
              {s.gender ?? "—"}
            </span>,
          ],
          ["Level", s.level_label ?? "—"],
          ["Notes", child.notes || "—"],
        ]}
      />
    );
  if (p.tab === "Family")
    return (
      <div className="space-y-4 break-words">
        {child.parent_students.length ? (
          child.parent_students.map(({ parents: parent }, i) =>
            parent?.profiles ? (
              <div key={parent.id} className="space-y-1">
                <strong>{parent.profiles.full_name}</strong>
                <ContactNumber value={parent.profiles.phone} />
                <p>{parent.profiles.email}</p>
                <p>
                  {[parent.address, parent.postal_code].filter(Boolean).join(", ") || "No address recorded"}
                </p>
              </div>
            ) : (
              <p key={i}>Parent details unavailable</p>
            ),
          )
        ) : (
          <>
            <strong>Provisional contact</strong>
            <p>{child.provisional_contact_name || "—"}</p>
            <ContactNumber value={child.provisional_contact_phone} />
            <p>{child.provisional_contact_email || "—"}</p>
          </>
        )}
      </div>
    );
  if (p.tab === "Swimming")
    return (
      <div className="space-y-2">
        <h3 className="font-semibold">Skill progress</h3>
        {grades?.length ? (
          grades.map((g) => (
            <p key={g.id}>
              {g.skill} · {g.grade}
            </p>
          ))
        ) : (
          <p>{grades ? "No skills graded yet." : "Skill progress unavailable."}</p>
        )}
        <h3 className="pt-2 font-semibold">Enrolments</h3>
        {child.student_class_enrolments.map((e, i) => (
          <p key={i}>
            {e.classes ? <ClassName title={e.classes.title} colour={p.classColour?.(e.classes.id)} /> : "Class unavailable"} · {date(e.enrolled_at)} –{" "}
            {e.is_active ? "Present" : date(e.unenrolled_at)}
          </p>
        ))}
      </div>
    );
  return (
    <div className="space-y-3">
      <Facts
        rows={[
          ["Status", s.is_active ? "Active" : "Inactive"],
          ["Inactive since", date(s.inactivated_at)],
        ]}
      />
      {showTag && (
        <Facts
          rows={[
            [
              "Payment tag",
              tag ? (
                <PaymentTagField
                  key={s.id}
                  student={s}
                  tag={tag}
                  canEdit={!!p.editTag}
                  onSaved={(saved) => {
                    set((shown) => shown && { ...shown, tag: saved });
                    p.onTagSaved?.();
                  }}
                />
              ) : (
                "Unavailable"
              ),
            ],
          ]}
        />
      )}
      {p.showPackages &&
        (p.packageLoading ? (
          <p>Loading package details…</p>
        ) : p.packageError ? (
          <p>Package information unavailable.</p>
        ) : (
          <Facts
            rows={[
              ["Package", !c || c.coverage === "ad_hoc" ? "Ad-hoc" : (c.packageName ?? "Package")],
              ["Lessons left", c?.lessonsRemaining ?? "—"],
              ["Expires", c && hasNoEndDate(c) ? NO_END_DATE : date(c?.expiresOn ?? null)],
            ]}
          />
        ))}
    </div>
  );
}
