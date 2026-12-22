
import { ClassOptions, IdenticalClassesNotice } from "@/components/ClassOptions";
import type { ClassChoice } from "@/lib/classChoices";
import { InfoTip } from "@/components/ui/InfoTip";
import { PhoneInput } from "@/components/PhoneInput";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { ContactHint } from "@/components/ContactHint";
import { StartsOnField } from "@/components/StartsOnField";
import { GenderField } from "@/components/GenderField";
import { checkEmail } from "@/lib/sgPhone";
import type { AddStudentState } from "../domain/useAddStudent";
import {
  describeCandidate,
  partitionCandidates,
  type RosterCandidate,
} from "../domain/rosterDuplicates";

export function AddStudentModal(p: {
  add: AddStudentState;
  classOptions: ClassChoice[];
  classLoadError?: string | null;
  classesLoading?: boolean;
}) {
  const { add } = p;
  return (
    <Modal title="Add a student" open={add.addOpen} onClose={add.close}>
      <div className="space-y-4">
        <p className="text-body text-ink-secondary">
          Use this for a child already attending whose parent hasn’t signed up. They appear on the coach’s roster immediately.<InfoTip about="adding a student" text="Invite the parent later to connect the attendance already recorded." />
        </p>

        <label className="block">
          <span className="text-label font-semibold text-ink-secondary">
            Child&apos;s full name
          </span>
          <input
            value={add.addName}
            onChange={(e) => add.setAddName(e.target.value)}
            className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </label>

        <label className="block">
          <span className="text-label font-semibold text-ink-secondary">Class</span>
          <select
            value={add.addClassId}
            onChange={(e) => add.setAddClassId(e.target.value)}
            className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body"
          >
            <option value="">{p.classesLoading ? "Loading classes…" : "Choose a class…"}</option>
            <ClassOptions choices={p.classOptions} />
          </select>
        </label>
        <IdenticalClassesNotice choices={p.classOptions} />
        {p.classLoadError && <p role="alert" className="text-label text-status-danger-text">{p.classLoadError}</p>}

        {add.addClassId && (
          <StartsOnField
            start={add.start}
            childName={add.addName.trim()}
            saveLabel="Add student"
          />
        )}

        <label className="block">
          <span className="text-label font-semibold text-ink-secondary">
            Date of birth <span className="font-normal">(optional)</span>
          </span>
          <input
            type="date"
            value={add.addDob}
            onChange={(e) => add.setAddDob(e.target.value)}
            className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body"
          />
        </label>

        <GenderField value={add.addGender} onChange={add.setAddGender} />

        <div className="grid grid-cols-1 gap-3">
          <div className="block">
            <span className="text-label font-semibold text-ink-secondary">
              Parent&apos;s phone <span className="text-status-danger-text">*</span>
            </span>
            <PhoneInput value={add.addPhone} onChange={add.setAddPhone} label="Parent's phone *" placeholder="9123 4567" />
          </div>
          <label className="block">
            <span className="text-label font-semibold text-ink-secondary">
              Parent&apos;s email <span className="font-normal">(optional)</span>
            </span>
            <input
              type="email"
              value={add.addEmail}
              onChange={(e) => add.setAddEmail(e.target.value)}
              className="mt-1 w-full rounded-control border border-border-strong px-3 py-2 text-body"
            />
            <ContactHint check={checkEmail(add.addEmail)} />
          </label>
        </div>
        <p className="-mt-1 text-label text-ink-muted">
          Phone required · Email optional<InfoTip about="parent invitations" text="Add an email now to use for the parent invitation." />
        </p>

        {add.addError && (
          <p className="rounded-card border border-status-danger-border bg-status-danger-bg px-3 py-2 text-label text-status-danger-text">
            {add.addError}
          </p>
        )}

        {add.addDupCandidates.length > 0 &&
          (() => {
            const { strong, weak } = partitionCandidates(add.addDupCandidates);
            const Row = (c: RosterCandidate) => (
              <li key={c.student_id}>
                <span className="font-medium">{c.full_name}</span>{" "}
                <span className="text-status-warning-text">— {describeCandidate(c)}</span>
              </li>
            );
            return (
              <div className="rounded-card border border-status-warning-border bg-status-warning-bg px-3 py-2 text-label text-status-warning-text">
                <p className="font-semibold">
                  This may already be on your roster
                </p>
                {strong.length > 0 && (
                  <>
                    <p className="mt-1 text-label text-status-warning-text">
                      Same phone number:
                    </p>
                    <ul className="ml-4 list-disc">{strong.map(Row)}</ul>
                  </>
                )}
                {weak.length > 0 && (
                  <>
                    <p className="mt-1 text-label text-status-warning-text">
                      Same name:
                    </p>
                    <ul className="ml-4 list-disc">{weak.map(Row)}</ul>
                  </>
                )}
                <p className="mt-2 text-label">
                  If this is a new child (a sibling can share a phone), add
                  them anyway. If it is the same child, close this and find
                  them on the roster instead.
                </p>
              </div>
            );
          })()}

        <Button
          className="w-full"
          disabled={
            add.addBusy ||
            !add.addName.trim() ||
            !add.addClassId ||
            !add.addPhone.trim() ||
            !add.addGender
          }
          onClick={add.handleAddStudent}
        >
          {add.addBusy
            ? "Adding…"
            : add.addConfirmed && add.addDupCandidates.length > 0
              ? "Add anyway"
              : "Add student"}
        </Button>
      </div>
    </Modal>
  );
}
