"use client";


import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { childLabels, type LabelledChild } from "@/lib/childLabels";
import { classChoices } from "@/lib/classChoices";
import { filterEligibleKids } from "@/lib/makeupSearch";
import { bookMakeup, bookTrial, cancelMakeupBooking, cancelTrialBooking } from "../dao/lessonDetail.rpc";
import type { ClassInfo, EligibleKid, RosterRow, SaveMsg } from "../types";

function homeOptions(kid: EligibleKid, category: string) {
  const homes = kid.home_classes.filter(c => c.category_id === category);
  const options = classChoices(homes);
  return options.some(o => o.ambiguous) ? null : options;
}

export function useGuestBooking(input: {
  classId: string;
  date: string;
  cls: ClassInfo | null;
  kids: EligibleKid[];
  trialKids: LabelledChild[];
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

  const kidLabels = useMemo(() => childLabels([...kids, ...trialKids]), [kids, trialKids]);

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
    kidLabels,
    requestBook,
    cancelBooking,
  };
}

export type GuestBookingState = ReturnType<typeof useGuestBooking>;
