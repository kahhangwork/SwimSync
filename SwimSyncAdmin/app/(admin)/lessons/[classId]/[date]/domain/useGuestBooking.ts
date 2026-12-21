"use client";


import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { compareValues, dayOfWeekOrder } from "@/lib/tableSort";
import { capitalizeDay, formatTime } from "@/lib/utils";
import { filterEligibleKids } from "@/lib/makeupSearch";
import { bookMakeup, bookTrial, cancelMakeupBooking, cancelTrialBooking } from "../dao/lessonDetail.rpc";
import type { ClassInfo, EligibleKid, RosterRow, SaveMsg } from "../types";

function homeOptions(kid: EligibleKid, category: string) {
  const homes = kid.home_classes.filter(c => c.category_id === category);
  const titleKey = (title: string) => title.trim().replace(/\s+/g, " ").toLowerCase();
  const titles = new Set<string>();
  const repeated = new Set<string>();
  for (const home of homes) {
    const key = titleKey(home.title);
    if (titles.has(key)) repeated.add(key);
    titles.add(key);
  }
  homes.sort((a, b) => compareValues(a.title, b.title) ||
    dayOfWeekOrder(a.day_of_week)! - dayOfWeekOrder(b.day_of_week)! ||
    a.start_time.localeCompare(b.start_time) || a.id.localeCompare(b.id));
  const options = homes.map(c => ({
    id: c.id,
    label: repeated.has(titleKey(c.title))
      ? `${c.title} · ${capitalizeDay(c.day_of_week)} ${formatTime(c.start_time)}`
      : c.title,
  }));
  return new Set(options.map(o => titleKey(o.label))).size === options.length ? options : null;
}

export function useGuestBooking(input: {
  classId: string;
  date: string;
  cls: ClassInfo | null;
  kids: EligibleKid[];
  trialKids: { id: string; full_name: string }[];
  reload: () => void;
  setSaveMsg: Dispatch<SetStateAction<SaveMsg>>;
}) {
  const { classId, date, cls, kids, trialKids, reload, setSaveMsg } = input;
  const [bookKind, setBookKind] = useState<"makeup" | "trial" | null>(null);
  const [bookQuery, setBookQuery] = useState("");
  const [bookKid, setBookKid] = useState("");
  const [bookHome, setBookHome] = useState("");
  const pending = useRef(false);
  const [bookBusy, setBookBusy] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);

  const bookKidRow = kids.find((k) => k.id === bookKid);
  const choices = bookKidRow && cls ? homeOptions(bookKidRow, cls.category_id) : [];
  const homeClass =
    bookKidRow?.home_classes.find((c) => c.id === bookHome) ??
    (bookKidRow?.home_classes.length === 1 ? bookKidRow.home_classes[0] : undefined);
  const makeupCandidates = useMemo(() => {
    if (!cls) return [];
    return filterEligibleKids(
      kids.filter((k) => k.home_classes.some((c) => c.category_id === cls.category_id) && !k.home_classes.some((c) => c.id === cls.id)),
      bookQuery
    );
  }, [kids, cls, bookQuery]);

  async function runBooking(
    send: () => PromiseLike<{ error: { message: string } | null }>,
    reportError: (message: string) => void,
    onSuccess: () => void,
  ) {
    if (pending.current) return;
    pending.current = true;
    setBookBusy(true);
    try {
      const { error } = await send();
      if (error) {
        reportError(error.message.trim() || "Please try again.");
        return;
      }
    } catch {
      reportError("Connection lost. Refresh to check the booking.");
      return;
    } finally {
      pending.current = false;
      setBookBusy(false);
    }
    onSuccess();
  }

  function requestBook() {
    if (pending.current || !cls || (bookKind === "makeup" && !choices)) return;
    const candidates = bookKind === "trial" ? trialKids : makeupCandidates;
    const replacedHome = bookKind === "makeup" && bookHome && homeClass && homeClass.id !== bookHome;
    if (!bookKind || !bookKid || !candidates.some(kid => kid.id === bookKid) || replacedHome) {
      setBookKid("");
      setBookHome("");
      setBookError("Choose a child.");
      return;
    }
    if (bookKind === "makeup" && (!homeClass || homeClass.category_id !== cls?.category_id)) {
      setBookError("Choose which class this make-up replaces.");
      return;
    }
    setBookError(null);
    return runBooking(
      () => bookKind === "makeup"
        ? bookMakeup(classId, date, bookKid, homeClass?.id ?? null)
        : bookTrial(classId, date, bookKid),
      setBookError,
      () => {
        setBookKind(null);
        setBookKid("");
        setBookHome("");
        setBookQuery("");
        reload();
      },
    );
  }

  async function cancelBooking(row: RosterRow) {
    const { bookingId } = row;
    if (!bookingId) return;
    const fn = row.kind === "trial" ? cancelTrialBooking : cancelMakeupBooking;
    await runBooking(
      () => fn(bookingId),
      message => setSaveMsg({ kind: "error", text: `Could not cancel the booking: ${message}` }),
      reload,
    );
  }

  return {
    bookKind,
    setBookKind,
    bookQuery,
    setBookQuery,
    bookKid,
    setBookKid,
    bookHome,
    setBookHome,
    bookBusy,
    bookError,
    setBookError,
    bookKidRow,
    choices,
    makeupCandidates,
    requestBook,
    cancelBooking,
  };
}

export type GuestBookingState = ReturnType<typeof useGuestBooking>;
