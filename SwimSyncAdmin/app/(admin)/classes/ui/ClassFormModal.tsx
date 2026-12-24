import { InfoTip } from "@/components/ui/InfoTip";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { CLASS_COLOURS } from "@/lib/classColours";
import { coachLabels } from "@/lib/personLabels";
import { Field } from "./Field";
import { DAYS } from "../constants";
import { endAfter } from "../domain/classLength";
import { capitalize } from "../domain/classRows";
import { formatTime } from "@/lib/utils";
import type { useClassForm } from "../domain/useClassForm";
import type { Coach } from "../types";
import { PriceAndCoach, type CoachChange, type LengthChange, type PriceChange } from "./PriceAndCoach";
import type { Enums } from "@/lib/database.overrides";

export function ClassFormModal({
  form,
  coaches,
  price,
  coach,
  length,
  changesLength,
  seesPrice,
}: {
  form: ReturnType<typeof useClassForm>;
  coaches: Coach[];
  price: PriceChange | null;
  coach: CoachChange | null;
  length: LengthChange;
  changesLength: boolean;
  seesPrice: boolean;
}) {
  const {
    showModal,
    setShowModal,
    saving,
    saveError,
    editing,
    title,
    setTitle,
    coachId,
    setCoachId,
    day,
    setDay,
    startTime,
    setStartTime,
    endTime,
    setEndTime,
    locationId,
    setLocationId,
    setsPrice,
    rate,
    setRate,
    dayLock,
    categories,
    categoryId,
    setCategoryId,
    capacity,
    setCapacity,
    colour,
    setColour,
    pickerOptions,
    handleSubmit,
  } = form;

  const busy = saving || !!coach?.saving || !!price?.saving || length.saving;
  const unsaved = !!coach?.isOpen || !!price?.isOpen || length.isOpen;
  const close = () => setShowModal(false);

  const labels = coachLabels(coaches);
  const endsToday = length.today ? endAfter(startTime, length.today.value) : endTime;

  return (
    <Modal
      title={editing ? "Edit Class" : "Create New Class"}
      open={showModal}
      onClose={close}
      dismissDisabled={busy}
      size="lg"
    >
      <div className="space-y-4">
        <Field
          label="Class Name"
          placeholder="e.g. Saturday Beginners"
          value={title}
          onChange={setTitle}
        />

        <div className={editing ? undefined : "grid grid-cols-2 gap-3"}>
        {!editing && (
        <div>
          <label className="block text-body font-medium text-ink-secondary mb-1.5">
            Coach
          </label>
          <select
            value={coachId}
            onChange={(e) => setCoachId(e.target.value)}
            className="w-full rounded-control border border-border-strong bg-surface px-3 py-2.5 text-body focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">— Choose a coach —</option>
            {coaches.filter((c) => !c.disabled).map((c) => (
              <option key={c.id} value={c.id}>
                {labels.get(c.id)}
              </option>
            ))}
          </select>
        </div>
        )}

        <div>
          <label className="block text-body font-medium text-ink-secondary mb-1.5">
            Day
          </label>
          <select
            value={day}
            onChange={(e) => setDay(e.target.value as Enums<"day_of_week"> | "")}
            disabled={dayLock !== "open"}
            aria-describedby={dayLock === "locked" ? "class-day-locked" : undefined}
            className="w-full rounded-control border border-border-strong bg-surface px-3 py-2.5 text-body focus:outline-none focus:ring-2 focus:ring-primary disabled:bg-ground disabled:text-ink-muted disabled:cursor-not-allowed"
          >
            <option value="">— Choose a day —</option>
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {capitalize(d)}
              </option>
            ))}
          </select>
          {dayLock === "locked" && (
            <p id="class-day-locked" className="mt-1 text-label text-ink-muted">
              Fixed — this class already has lessons on {capitalize(day)}. For a
              new day, create a new class.
            </p>
          )}
        </div>
        </div>

        <div>
          <label htmlFor="class-category" className="inline-block text-body font-medium text-ink-secondary mb-1">Category <span className="text-status-danger-text">*</span></label>
          <InfoTip about="Category" text="Category determines eligible packages and trial pricing. Set the regular lesson price on the class." />
          <select id="class-category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-control border border-border-strong bg-surface px-3 py-2.5 text-body focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Choose a category…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Start Time"
            placeholder="09:00"
            type="time"
            value={startTime}
            onChange={setStartTime}
          />
          {editing ? (
            <div>
              <p className="mb-1.5 text-body font-medium text-ink-secondary">End Time</p>
              <p className="py-2.5 text-body text-ink">{endsToday ? formatTime(endsToday) : "—"}</p>
            </div>
          ) : (
            <Field
              label="End Time"
              placeholder="10:00"
              type="time"
              value={endTime}
              onChange={setEndTime}
            />
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-body font-medium text-ink-secondary mb-1.5">
              Location <span className="text-status-danger-text">*</span>
            </label>
            <select
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className="w-full rounded-control border border-border-strong bg-surface px-3 py-2.5 text-body focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">Choose a location…</option>
              {pickerOptions.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                  {l.archived_at ? " (archived)" : ""}
                </option>
              ))}
            </select>
            <p className="mt-1 text-label text-ink-muted">
              Manage the list on the{" "}
              <a href="/locations" className="text-primary hover:underline">
                Locations
              </a>{" "}
              page.
            </p>
          </div>
          {editing ? null : setsPrice ? (
            <Field
              label="Price per lesson (S$)"
              placeholder="40"
              type="number"
              value={rate}
              onChange={setRate}
            />
          ) : (
            <p className="self-end rounded-card border border-status-warning-border bg-status-warning-bg px-3 py-2 text-body text-status-warning-text">
              Your role can&apos;t set prices, so this class starts at S$0 a lesson. Ask someone with Pricing access to set the price. Invoices can&apos;t be generated for its lessons until then.
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="class-max-students" className="inline-block text-body font-medium text-ink-secondary mb-1">Max students</label>
            <InfoTip about="Capacity" text="The calendar shows the current count and maximum. A full class blocks new enrolments and can block guest bookings." />
            <input id="class-max-students"
              type="number"
              min={1}
              step={1}
              placeholder={
                categories.find((c) => c.id === categoryId)?.default_capacity
                  ?.toString() ?? "No limit"
              }
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              className="w-full rounded-control border border-border-strong bg-surface px-3 py-2.5 text-body focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <p className="mt-1 text-label text-ink-muted">
              Leave blank for the category default. Full classes cannot accept new enrolments.
            </p>
          </div>
          <div>
            <label className="block text-body font-medium text-ink-secondary mb-1.5">
              Calendar colour
            </label>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Calendar colour">
              <button
                type="button"
                role="radio"
                aria-checked={colour === null}
                title="No colour"
                onClick={() => setColour(null)}
                className={`h-7 w-7 rounded-full border border-border-strong bg-surface text-label text-ink-muted ${
                  colour === null ? "ring-2 ring-offset-1 ring-border" : ""
                }`}
              >
                —
              </button>
              {CLASS_COLOURS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  role="radio"
                  aria-checked={colour === c.key}
                  aria-label={c.label}
                  title={c.label}
                  onClick={() => setColour(c.key)}
                  className={`h-7 w-7 rounded-full ${c.dot} ${
                    colour === c.key ? `ring-2 ring-offset-1 ${c.ring}` : ""
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {saveError && (
          <p className="text-body text-status-danger-text bg-status-danger-bg rounded-card px-3 py-2">
            {saveError}
          </p>
        )}

        <div className="flex gap-3 pt-2">
          <Button
            variant="outline"
            className="flex-1"
            onClick={close}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button
            className="flex-1"
            disabled={saving || unsaved}
            onClick={handleSubmit}
          >
            {saving ? "Saving…" : editing ? "Save Changes" : "Create Class"}
          </Button>
        </div>

        {unsaved && (
          <p className="text-label text-ink-secondary">Save or cancel the price, coach or length change below first.</p>
        )}

        {editing && (
          <PriceAndCoach editing={editing} coaches={coaches} price={price} coach={coach} length={length} changesLength={changesLength} seesPrice={seesPrice} locked={saving} />
        )}
      </div>
    </Modal>
  );
}
