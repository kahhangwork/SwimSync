import { Modal } from "@/components/Modal";
import { Button } from "@/components/Button";
import { longDay } from "@/lib/longDay";
import { classLabel } from "@/lib/holidayClasses";
import { useHolidayClasses } from "../domain/useHolidayClasses";

type Props = {
  school: string;
  date: string;
  onClose: () => void;
  onReview: (action: "void" | "restore", date: string, classes: string[]) => Promise<void>;
};

export function HolidayClasses({ school, date, onClose, onReview }: Props) {
  const { rows, failed, action, setAction, chosen, setChosen } = useHolidayClasses(school, date);
  const choices = rows?.filter(row => action === "void" ? row.can_void : row.can_restore);
  return (
    <Modal open title="Choose classes" onClose={onClose}>
      <p className="mb-3 font-medium">{longDay(date)}</p>
      {failed ? <p role="alert">Could not load classes. Close this window and try again.</p>
        : !rows ? <p role="status">Loading classes…</p>
        : !rows.length ? <p>No classes can be changed on this date.</p>
        : <>
          <div className="mb-3 flex flex-wrap gap-4 text-body">
            {(["void", "restore"] as const).map(value =>
              <label className="flex items-center gap-2" key={value}>
                <input type="radio" name="holiday-action" checked={action === value}
                  disabled={!rows.some(row => value === "void" ? row.can_void : row.can_restore)}
                  onChange={() => { setAction(value); setChosen([]); }} />
                {value === "void" ? "Void classes" : "Restore classes"}
              </label>
            )}
          </div>
          <p className="mb-2 text-body-secondary text-ink-muted">
            Only selected classes will change attendance. Check any changes to shared credits in the next step.
          </p>
          {choices?.map(row => (
            <label key={row.id} className="flex items-center gap-3 border-b border-border py-3 text-body">
              <input type="checkbox" checked={chosen.includes(row.id)}
                onChange={event => setChosen(event.target.checked ? [...chosen, row.id] : chosen.filter(id => id !== row.id))} />
              {classLabel(row)}
            </label>
          ))}
        </>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!chosen.length} onClick={async () => {
          if (!chosen.length) return;
          onClose();
          await onReview(action, date, chosen);
        }}>Review changes</Button>
      </div>
    </Modal>
  );
}
