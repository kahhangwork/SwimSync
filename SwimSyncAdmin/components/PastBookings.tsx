import { ClassName } from "@/components/ui/ClassName";
import { Person } from "@/components/ui/Person";
import { RowMenu, RowMenuItem } from "@/components/ui/RowMenu";
import { longDay } from "@/lib/longDay";

type Booking = {
  id: string;
  student_name: string;
  class_title: string;
  class_colour: string | null | undefined;
  session_date: string;
};

type Props<B extends Booking> = {
  testId: string;
  title: string;
  text: string;
  rows: B[];
  cancelling?: boolean;
  onCancel: (id: string) => void;
  action: (booking: B) => React.ReactNode;
};

export function PastBookings<B extends Booking>({ testId, title, text, rows, cancelling, onCancel, action }: Props<B>) {
  if (rows.length === 0) return null;
  return (
    <div data-testid={testId} className="mb-6 overflow-hidden rounded-card border border-status-danger-border bg-surface">
      <div className="border-b border-status-danger-border bg-status-danger-bg px-4 py-3">
        <h2 className="text-headline font-semibold text-status-danger-text">{title}</h2>
        <p className="mt-0.5 text-body-secondary text-status-danger-text">{text}</p>
      </div>
      <ul className="divide-y divide-divider">
        {rows.map((b) => (
          <li
            key={b.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2 text-body text-ink-secondary sm:grid-cols-[minmax(0,14rem)_minmax(0,16rem)_8rem_1fr]"
          >
            <span className="font-medium text-ink"><Person name={b.student_name} /></span>
            <span><ClassName title={b.class_title} colour={b.class_colour} /></span>
            <span>{longDay(b.session_date)}</span>
            <span className="flex items-center gap-1">
              {action(b)}
              <RowMenu label={`More actions for ${b.student_name}`}>
                <RowMenuItem destructive disabled={cancelling} onClick={() => onCancel(b.id)}>Cancel</RowMenuItem>
              </RowMenu>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
