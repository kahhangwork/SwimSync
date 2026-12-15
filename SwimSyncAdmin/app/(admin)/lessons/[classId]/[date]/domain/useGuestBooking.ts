"use client";


import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { filterEligibleKids } from "@/lib/makeupSearch";
import { bookMakeup, bookTrial, cancelMakeupBooking, cancelTrialBooking } from "../dao/lessonDetail.rpc";
import type { ClassInfo, EligibleKid, RosterRow, SaveMsg } from "../types";

export function useGuestBooking(input: {
  classId: string;
  date: string;
  cls: ClassInfo | null;
  kids: EligibleKid[];
  reload: () => void;
  setSaveMsg: Dispatch<SetStateAction<SaveMsg>>;
}) {
  const { classId, date, cls, kids, reload, setSaveMsg } = input;
  const [bookKind, setBookKind] = useState<"makeup" | "trial" | null>(null);
  const [bookQuery, setBookQuery] = useState("");
  const [bookKid, setBookKid] = useState("");
  const [bookHome, setBookHome] = useState("");
  const [bookBusy, setBookBusy] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);

  const bookKidRow = kids.find((k) => k.id === bookKid);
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

  async function doBook() {
    if (!cls) return;
    setBookBusy(true);
    setBookError(null);
    const { error } =
      bookKind === "makeup"
        ? await bookMakeup(classId, date, bookKid, homeClass?.id ?? null)
        : await bookTrial(classId, date, bookKid);
    setBookBusy(false);
    if (error) {
      setBookError(error.message);
      return;
    }
    setBookKind(null);
    setBookKid("");
    setBookHome("");
    setBookQuery("");
    reload();
  }
  function requestBook() {
    if (!bookKid) {
      setBookError("Choose a child.");
      return;
    }
    if (bookKind === "makeup" && bookKidRow && bookKidRow.home_classes.length > 1 && !homeClass) {
      setBookError("Choose which class this make-up replaces.");
      return;
    }
    void doBook();
  }
  async function cancelBooking(row: RosterRow) {
    if (!row.bookingId) return;
    const fn = row.kind === "trial" ? cancelTrialBooking : cancelMakeupBooking;
    const { error } = await fn(row.bookingId);
    if (error) {
      setSaveMsg({ kind: "error", text: `Could not cancel the booking: ${error.message}` });
      return;
    }
    reload();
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
    makeupCandidates,
    requestBook,
    cancelBooking,
  };
}

export type GuestBookingState = ReturnType<typeof useGuestBooking>;
