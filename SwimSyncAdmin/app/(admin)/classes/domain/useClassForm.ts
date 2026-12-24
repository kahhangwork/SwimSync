import { useMemo, useRef, useState } from "react";
import { PRICE_HINT, priceFrom } from "@/lib/classPrice";
import { endAfter, minutesBetween } from "./classLength";
import { formLocationOptions } from "./locationOptions";
import * as repo from "../dao/classes.repo";
import type { ClassRow, LocationOpt } from "../types";
import type { Enums } from "@/lib/database.overrides";

export function useClassForm(load: () => void, setsPrice: boolean) {
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [coachId, setCoachId] = useState("");
  const [day, setDay] = useState<Enums<"day_of_week"> | "">("");
  const [startTime, setStartTime] = useState("");
  const [newEnd, setEndTime] = useState("");
  const [minutes, setMinutes] = useState(0);
  const [locationId, setLocationId] = useState("");
  const [rate, setRate] = useState("");
  const [editing, setEditing] = useState<ClassRow | null>(null);
  const [dayLock, setDayLock] = useState<"open" | "checking" | "locked">("open");
  const lockFor = useRef<string | null>(null);

  const [categories, setCategories] = useState<
    { id: string; name: string; default_capacity: number | null }[]
  >([]);
  const [categoryId, setCategoryId] = useState("");
  const [locations, setLocations] = useState<LocationOpt[]>([]);
  const [capacity, setCapacity] = useState("");
  const [colour, setColour] = useState<string | null>(null);

  async function loadCategories() {
    const { data } = await repo.loadCategories();
    setCategories(data ?? []);
  }

  async function loadLocations() {
    const { data } = await repo.loadLocations();
    setLocations((data ?? []) as LocationOpt[]);
  }

  const editingId = editing?.id ?? null;
  const endTime = editing ? endAfter(startTime, minutes) ?? "" : newEnd;

  function resetForm() {
    setTitle("");
    setCoachId("");
    setDay("");
    setStartTime("");
    setEndTime("");
    setLocationId("");
    setRate("");
    setCategoryId("");
    setCapacity("");
    setColour(null);
    setSaveError(null);
    setEditing(null);
    setDayLock("open");
    lockFor.current = null;
  }

  function openNew() {
    resetForm();
    setShowModal(true);
  }

  function openEdit(cls: ClassRow) {
    setTitle(cls.title);
    setCoachId("");
    setDay(cls.day_of_week);
    setStartTime(cls.start_time.slice(0, 5));
    setMinutes(minutesBetween(cls.start_time, cls.end_time));
    setLocationId(cls.location_id);
    setRate("");
    setCategoryId(cls.category_id ?? "");
    setCapacity(cls.capacity == null ? "" : String(cls.capacity));
    setColour(cls.colour);
    setSaveError(null);
    setEditing(cls);
    setShowModal(true);
    setDayLock("checking");
    lockFor.current = cls.id;
    repo.countLessons(cls.id).then(
      ({ count, error }) => {
        if (lockFor.current !== cls.id) return;
        setDayLock(!error && (count ?? 0) > 0 ? "locked" : "open");
      },
      () => {
        if (lockFor.current === cls.id) setDayLock("open");
      }
    );
  }

  async function handleSubmit() {
    if (!title || !day || !startTime || (!editingId && !newEnd) || !locationId || (!editingId && (!coachId || (setsPrice && !rate)))) {
      setSaveError("Please fill in all fields.");
      return;
    }
    const price = setsPrice ? priceFrom(rate) : 0;
    if (!editingId && price === null) {
      setSaveError(PRICE_HINT);
      return;
    }
    if (!categoryId) {
      setSaveError("Please choose a category.");
      return;
    }
    const capacityValue = capacity.trim() === "" ? null : Number(capacity);
    if (capacityValue !== null && (!Number.isInteger(capacityValue) || capacityValue < 1)) {
      setSaveError("Capacity must be a whole number of 1 or more, or left blank.");
      return;
    }
    if (!editing && minutesBetween(startTime, newEnd) <= 0) {
      setSaveError("The end time must be after the start time.");
      return;
    }
    if (editing && !endTime) {
      setSaveError("The class must end before midnight.");
      return;
    }
    setSaving(true);
    setSaveError(null);

    const details = {
      title,
      day_of_week: day,
      location_id: locationId,
      category_id: categoryId,
      capacity: capacityValue,
      colour,
    };

    if (editing) {
      const length = minutesBetween(editing.start_time, editing.end_time);
      const seenEnd = minutes === length ? editing.end_time : endAfter(editing.start_time, minutes)!;
      const move = startTime === editing.start_time.slice(0, 5) ? null : {
        to: { start_time: startTime, end_time: endTime },
        seen: { start_time: editing.start_time, end_time: seenEnd },
      };
      const { data, error } = await repo.updateClassDetails(editing.id, details, move);
      if (error || !data?.length) {
        setSaveError(error?.message ?? "Nothing was saved. Refresh the page and try again.");
        setSaving(false);
        return;
      }
    } else {
      const { error } = await repo.insertClass({ ...details, start_time: startTime, end_time: endTime, coach_id: coachId, price_per_lesson: price!, is_active: true });
      if (error) {
        setSaveError(error.message);
        setSaving(false);
        return;
      }
    }

    setSaving(false);
    setShowModal(false);
    resetForm();
    load();
  }

  const pickerOptions = useMemo(
    () => formLocationOptions(locations, locationId),
    [locations, locationId]
  );

  return {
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
    setMinutes,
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
    loadCategories,
    loadLocations,
    openNew,
    openEdit,
    handleSubmit,
  };
}
