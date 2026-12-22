import { useEffect, useMemo, useState } from "react";
import { labelBookings, type LabelledChild } from "@/lib/childLabels";
import { useGuardedLoad } from "@/components/useGuardedLoad";
import { todayInSg } from "@/lib/lessonDates";
import { choiceError, classChoices } from "@/lib/classChoices";
import { filterEligibleKids } from "@/lib/makeupSearch";
import * as repo from "../dao/makeups.repo";
import * as rpc from "../dao/makeups.rpc";
import {
  datesForClass,
  expiryWarningFor,
  homeClassOf,
  hostChoicesFor,
  toBookings,
  toEligible,
  toExtraMap,
  toLivePackages,
  toParentsOf,
} from "./makeupRows";
import type { Booking, ClassRow, EligibleKid, LivePackage } from "../types";

export function useMakeups() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [listedOn, setListedOn] = useState("");
  const [kids, setKids] = useState<LabelledChild[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const [bookOpen, setBookOpen] = useState(false);
  const [bookKid, setBookKid] = useState("");
  const [kidQuery, setKidQuery] = useState("");
  const [bookClass, setBookClass] = useState("");
  const [bookHome, setBookHome] = useState("");
  const [bookDate, setBookDate] = useState("");
  const [bookBusy, setBookBusy] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);

  const [eligible, setEligible] = useState<EligibleKid[]>([]);
  const [parentsOf, setParentsOf] = useState<Map<string, string[]>>(new Map());
  const [livePackages, setLivePackages] = useState<LivePackage[]>([]);
  const [extraDates, setExtraDates] = useState<Map<string, string[]>>(new Map());

  const [pickerLoading, setPickerLoading] = useState(true);
  const [pickerFailed, setPickerFailed] = useState(false);
  const [checkingExpiry, setCheckingExpiry] = useState(false);
  const [advisoryFailed, setAdvisoryFailed] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const retryPicker = useGuardedLoad(async isStale => {
    setBookKid("");
    setKidQuery("");
    setBookHome("");
    setBookClass("");
    setBookDate("");
    setBookError(null);
    setPickerLoading(true);
    setPickerFailed(false);
    setCheckingExpiry(false);
    setAdvisoryFailed(false);
    setParentsOf(new Map());
    setLivePackages([]);
    try {
      const [cls, kids, extras] = await Promise.all([
        repo.loadActiveClasses(), repo.loadStudents(), repo.loadOffScheduleSessions(todayInSg()),
      ]);
      if (isStale()) return;
      if (cls.error || kids.error || extras.error || !cls.data || !kids.data || !extras.data) throw new Error();
      setClasses(cls.data);
      setExtraDates(toExtraMap(extras.data));
      const candidates = toEligible(kids.data);
      setKids(kids.data);
      setEligible(candidates);
      async function loadAdvice() {
        setCheckingExpiry(true);
        try {
          const [parents, balances, terms] = await Promise.all([
            repo.loadParentLinks(candidates.map(k => k.id)), rpc.packageLiveBalances(), repo.loadPackageTerms(),
          ]);
          if (isStale()) return;
          if (parents.error || balances.error || terms.error || !parents.data || !balances.data || !terms.data) throw new Error();
          setParentsOf(toParentsOf(parents.data));
          setLivePackages(toLivePackages(balances.data, todayInSg(), new Map(terms.data.map(t => [t.id, t]))));
        } catch {
          if (!isStale()) setAdvisoryFailed(true);
        } finally {
          if (!isStale()) setCheckingExpiry(false);
        }
      }
      if (candidates.length) void loadAdvice();
    } catch {
      if (isStale()) return;
      setPickerFailed(true);
      setClasses([]);
      setEligible([]);
      setExtraDates(new Map());
    } finally {
      if (!isStale()) setPickerLoading(false);
    }
  });

  const loadAll = useGuardedLoad(async isStale => {
    setLoading(true);
    setLoadFailed(false);
    setCancelError(null);
    void retryPicker();
    try {
      const books = await repo.loadBookings();
      if (isStale()) return;
      if (books.error || !books.data) throw new Error();
      const att = books.data.length ? await repo.loadAttendance(books.data) : { data: [], error: null };
      if (isStale()) return;
      if (att.error || !att.data) throw new Error();
      const rows = toBookings(books.data, att.data);
      const today = todayInSg();
      setBookings(rows);
      setListedOn(today);
    } catch {
      if (isStale()) return;
      setBookings([]);
      setLoadFailed(true);
    } finally {
      if (!isStale()) setLoading(false);
    }
  });

  useEffect(() => { void loadAll(); }, [loadAll]);

  const labelled = useMemo(() => labelBookings(bookings, kids), [bookings, kids]);
  const upcoming = useMemo(() => labelled.filter(row => row.session_date >= listedOn), [labelled, listedOn]);
  const past = useMemo(() => labelled.filter(row => row.session_date < listedOn && !row.marked), [labelled, listedOn]);

  const kid = eligible.find((k) => k.id === bookKid);

  const homeClass = homeClassOf(kid, bookHome);

  const hostChoices = useMemo(
    () => hostChoicesFor(kid, homeClass, classes),
    [classes, kid, homeClass]
  );

  const homeOptions = useMemo(() => classChoices(kid?.home_classes ?? []), [kid]);
  const hostOptions = useMemo(() => classChoices(hostChoices), [hostChoices]);

  function datesFor(classId: string): string[] {
    return datesForClass(classes, extraDates, classId, todayInSg());
  }

  const expiryWarning = useMemo(
    () => expiryWarningFor(kid, bookDate, parentsOf, livePackages, homeClass),
    [kid, bookDate, parentsOf, livePackages, homeClass]
  );

  const kidMatches = useMemo(
    () =>
      filterEligibleKids(
        eligible.map((k) => ({
          ...k,
          home_class_titles: k.home_classes.map((c) => c.title),
        })),
        kidQuery
      ),
    [eligible, kidQuery]
  );

  async function handleBook() {
    setBookError(null);
    if (!bookKid || !bookClass || !bookDate) return;
    const classError = (homeClass && choiceError(homeOptions, homeClass.id)) || choiceError(hostOptions, bookClass);
    if (classError) {
      setBookError(classError);
      return;
    }
    setBookBusy(true);
    const fallback = "Could not confirm the booking. Reload to check before trying again.";
    try {
      const { error } = await rpc.bookMakeup({
        p_class_id: bookClass,
        p_session_date: bookDate,
        p_student_id: bookKid,
        p_home_class_id: homeClass?.id ?? null,
      });
      if (error) {
        setBookError(error.message.trim() || fallback);
        return;
      }
    } catch {
      setBookError(fallback);
      return;
    } finally {
      setBookBusy(false);
    }
    setBookOpen(false);
    await loadAll();
  }

  async function handleCancel(id: string) {
    if (cancelling) return;
    setCancelling(true);
    setCancelError(null);
    const fallback = "Could not confirm cancellation. Reload to check the booking.";
    try {
      const { error } = await rpc.cancelMakeupBooking({ p_booking_id: id });
      if (error) setCancelError(error.message.trim() || fallback);
      else await loadAll();
    } catch {
      setCancelError(fallback);
    } finally {
      setCancelling(false);
    }
  }

  return {
    loading,
    loadFailed,
    upcoming,
    past,
    retry: loadAll, cancelling, cancelError, pickerFailed, pickerLoading, retryPicker, checkingExpiry, advisoryFailed,
    handleCancel,
    bookOpen,
    setBookOpen,
    kid,
    homeClass,
    homeOptions,
    hostOptions,
    kidQuery,
    setKidQuery,
    kidMatches,
    bookKid,
    setBookKid,
    bookHome,
    setBookHome,
    bookClass,
    setBookClass,
    bookDate,
    setBookDate,
    datesFor,
    expiryWarning,
    bookBusy,
    bookError,
    handleBook,
  };
}

export type MakeupsState = ReturnType<typeof useMakeups>;
