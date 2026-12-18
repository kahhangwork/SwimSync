import { useEffect, useMemo, useState } from "react";
import { useTableSort } from "@/components/Table";
import { todayInSg } from "@/lib/lessonDates";
import { filterEligibleKids } from "@/lib/makeupSearch";
import * as repo from "../dao/makeups.repo";
import type { AttendanceSelectRow } from "../dao/makeups.repo";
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
  const [upcoming, setUpcoming] = useState<Booking[]>([]);
  const [past, setPast] = useState<Booking[]>([]);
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

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);

    const [{ data: cls }, { data: books, error: booksError }, { data: kids }, { data: extras }] =
      await Promise.all([
        repo.loadActiveClasses(),
        repo.loadBookings(),
        repo.loadStudents(),
        repo.loadOffScheduleSessions(todayInSg()),
      ]);

    setLoadFailed(!!booksError);
    setClasses((cls ?? []) as ClassRow[]);

    setExtraDates(toExtraMap(extras));

    const today = todayInSg();
    const ids = (books ?? []).map((b) => b.student_id);
    const { data: att } = ids.length
      ? await repo.loadAttendance(ids)
      : { data: [] as AttendanceSelectRow[] };

    const rows: Booking[] = toBookings(books, att);
    setUpcoming(rows.filter((r) => r.session_date >= today));
    setPast(rows.filter((r) => r.session_date < today && !r.marked));

    setEligible(toEligible(kids));

    const kidIds = (kids ?? []).map((k) => k.id);
    if (kidIds.length) {
      repo.loadParentLinks(kidIds).then(({ data }) => {
        setParentsOf(toParentsOf(data));
      });
    }
    Promise.all([rpc.packageLiveBalances(), repo.loadPackageChildren()]).then(
      ([{ data }, { data: owners }]) => {
        const today2 = todayInSg();
        const childOf = new Map(
          (owners ?? []).filter((o) => o.student_id).map((o) => [o.id, o.student_id as string])
        );
        setLivePackages(toLivePackages(data, today2, childOf));
      }
    );

    setLoading(false);
  }

  const kid = eligible.find((k) => k.id === bookKid);

  const homeClass = homeClassOf(kid, bookHome);

  const hostChoices = useMemo(
    () => hostChoicesFor(kid, homeClass, classes),
    [classes, kid, homeClass]
  );

  function datesFor(classId: string): string[] {
    return datesForClass(classes, extraDates, classId, todayInSg());
  }

  const expiryWarning = useMemo(
    () => expiryWarningFor(kid, bookDate, parentsOf, livePackages, homeClass),
    [kid, bookDate, parentsOf, livePackages]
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
    setBookBusy(true);
    const { error } = await rpc.bookMakeup({
      p_class_id: bookClass,
      p_session_date: bookDate,
      p_student_id: bookKid,
      p_home_class_id: homeClass?.id ?? null,
    });
    setBookBusy(false);
    if (error) {
      setBookError(error.message);
      return;
    }
    setBookOpen(false);
    setBookKid("");
    setKidQuery("");
    setBookHome("");
    setBookClass("");
    setBookDate("");
    await loadAll();
  }

  async function handleCancel(id: string) {
    const { error } = await rpc.cancelMakeupBooking({
      p_booking_id: id,
    });
    if (!error) await loadAll();
  }

  const makeupSort = useTableSort<Booking>({
    key: "session_date",
    accessors: {
      marked: (b) => (b.marked ? "Marked" : "Awaiting the lesson"),
    },
  });
  const visibleUpcoming = makeupSort.apply(upcoming);

  return {
    loading,
    loadFailed,
    upcoming,
    past,
    visibleUpcoming,
    makeupSort,
    handleCancel,
    bookOpen,
    setBookOpen,
    kid,
    homeClass,
    hostChoices,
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
