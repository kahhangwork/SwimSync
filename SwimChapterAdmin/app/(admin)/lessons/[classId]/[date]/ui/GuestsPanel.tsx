
import { Button } from "@/components/Button";
import type { LessonDetail } from "../domain/useLessonDetail";
import type { GuestBookingState } from "../domain/useGuestBooking";

export function GuestsPanel({ date, ld, gb }: { date: string; ld: LessonDetail; gb: GuestBookingState }) {
  const { guestCount, today, cancelled, dirty, pickerPending, pickerError, retryPicker } = ld;
  const disabled = date < today || !!cancelled || dirty || pickerPending || !!pickerError;
  const { setBookKind, setBookError } = gb;

  return (
    <section className="rounded-card border border-border bg-surface p-4">
      <h2 className="mb-2 font-semibold text-ink">Guests</h2>
      <p className="text-label text-ink-muted">
        {guestCount === 0 ? "No trial or make-up guests booked into this lesson." : `${guestCount} guest${guestCount === 1 ? "" : "s"} booked — they appear in the attendance table above.`}
      </p>
      {dirty && !cancelled && date >= today && <p className="mt-2 text-label text-ink-muted">Save attendance before booking a guest. Booking reloads the roster.</p>}
      {pickerPending && <p role="status" className="mt-2 text-label text-ink-muted">Loading students for guest bookings…</p>}
      {pickerError && (
        <div role="alert" className="mt-2 text-label text-status-danger-text">
          {pickerError} <Button variant="ghost" onClick={retryPicker}>Retry</Button>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => { setBookKind("makeup"); setBookError(null); }} disabled={disabled}>
          Book a make-up into this lesson
        </Button>
        <Button size="sm" variant="outline" onClick={() => { setBookKind("trial"); setBookError(null); }} disabled={disabled}>
          Book a trial into this lesson
        </Button>
      </div>
      {date < today && <p className="mt-2 text-label text-ink-muted">Bookings are for today or a future lesson.</p>}
    </section>
  );
}
