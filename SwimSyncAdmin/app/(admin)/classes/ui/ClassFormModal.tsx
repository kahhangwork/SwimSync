import { InfoTip } from "@/components/ui/InfoTip";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { CLASS_COLOURS } from "@/lib/classColours";
import { Field } from "./Field";
import { DAYS } from "../constants";
import { capitalize } from "../domain/classRows";
import type { useClassForm } from "../domain/useClassForm";
import type { Coach } from "../types";
import type { Enums } from "@/lib/database.overrides";

export function ClassFormModal({
  form,
  coaches,
}: {
  form: ReturnType<typeof useClassForm>;
  coaches: Coach[];
}) {
  const {
    showModal,
    setShowModal,
    saving,
    saveError,
    editingId,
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
    correctInPlace,
    setCorrectInPlace,
    dayLock,
    categories,
    categoryId,
    setCategoryId,
    capacity,
    setCapacity,
    colour,
    setColour,
    moneyChanged,
    pickerOptions,
    handleSubmit,
  } = form;

  return (
    <Modal
      title={editingId ? "Edit Class" : "Create New Class"}
      open={showModal}
      onClose={() => setShowModal(false)}
      size="lg"
    >
      <div className="space-y-4">
        <Field
          label="Class Name"
          placeholder="e.g. Saturday Beginners"
          value={title}
          onChange={setTitle}
        />

        <div className="grid grid-cols-2 gap-3">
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
            {coaches.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </select>
        </div>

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
          <Field
            label="End Time"
            placeholder="10:00"
            type="time"
            value={endTime}
            onChange={setEndTime}
          />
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
          {setsPrice ? (
            <Field
              label="Rate per Lesson (S$)"
              placeholder="40"
              type="number"
              value={rate}
              onChange={setRate}
            />
          ) : !editingId ? (
            <p className="self-end rounded-card border border-status-warning-border bg-status-warning-bg px-3 py-2 text-body text-status-warning-text">
              Your role can&apos;t set prices, so this class starts at S$0 a lesson. Ask someone with Pricing access to set the price before its first lesson. Lessons on earlier days stay at S$0 unless the price is saved as “Fixing a mistake”.
            </p>
          ) : rate ? (
            <p className="self-end text-body text-ink-secondary">
              Rate per lesson: S${Number(rate).toFixed(2)}. Your role can&apos;t change it.
            </p>
          ) : null}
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

        {moneyChanged && (
          <div className="rounded-card border border-status-warning-border bg-status-warning-bg p-3 space-y-2">
            <p className="text-body font-medium text-status-warning-text">
              You changed the price or coach. Which is this?
            </p>
            <label className="flex items-start gap-2 text-body text-status-warning-text">
              <input
                type="radio"
                className="mt-1"
                checked={!correctInPlace}
                onChange={() => setCorrectInPlace(false)}
              />
              <span>
                <strong>A change from today.</strong> Lessons already taught
                keep the old rate, and invoices and coach pay for them are
                unaffected.
              </span>
            </label>
            <label className="flex items-start gap-2 text-body text-status-warning-text">
              <input
                type="radio"
                className="mt-1"
                checked={correctInPlace}
                onChange={() => setCorrectInPlace(true)}
              />
              <span>
                <strong>Fixing a mistake.</strong> The old value was never
                right, so past lessons are re-valued too. Blocked if the month
                has already been invoiced or paid out.
              </span>
            </label>
          </div>
        )}

        {saveError && (
          <p className="text-body text-status-danger-text bg-status-danger-bg rounded-card px-3 py-2">
            {saveError}
          </p>
        )}

        <div className="flex gap-3 pt-2">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => setShowModal(false)}
          >
            Cancel
          </Button>
          <Button
            className="flex-1"
            disabled={saving}
            onClick={handleSubmit}
          >
            {saving ? "Saving…" : editingId ? "Save Changes" : "Create Class"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
