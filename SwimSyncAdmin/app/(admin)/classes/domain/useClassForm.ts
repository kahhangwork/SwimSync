import { useMemo, useRef, useState } from "react";
import { todayInSg } from "@/lib/lessonDates";
import { formLocationOptions } from "./locationOptions";
import * as repo from "../dao/classes.repo";
import * as rpc from "../dao/classes.rpc";
import type { ClassRow, LocationOpt } from "../types";
import type { Enums } from "@/lib/database.overrides";

export function useClassForm(load: () => void, setsPrice: boolean) {
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [coachId, setCoachId] = useState("");
  const [day, setDay] = useState<Enums<"day_of_week"> | "">("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [locationId, setLocationId] = useState("");
  const [rate, setRate] = useState("");
  const [original, setOriginal] = useState<{ price: number | null; coachId: string }>({
    price: null,
    coachId: "",
  });
  const [correctInPlace, setCorrectInPlace] = useState(false);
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

  const moneyChanged =
    editingId !== null &&
    ((setsPrice && parseFloat(rate) !== original.price) || coachId !== original.coachId);

  function resetForm() {
    setOriginal({ price: null, coachId: "" });
    setCorrectInPlace(false);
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
    setEditingId(null);
    setDayLock("open");
    lockFor.current = null;
  }

  function openNew() {
    resetForm();
    setShowModal(true);
  }

  function openEdit(cls: ClassRow) {
    setOriginal({ price: cls.price_per_lesson, coachId: cls.coach_id });
    setCorrectInPlace(false);
    setTitle(cls.title);
    setCoachId(cls.coach_id);
    setDay(cls.day_of_week);
    setStartTime(cls.start_time.slice(0, 5));
    setEndTime(cls.end_time.slice(0, 5));
    setLocationId(cls.location_id);
    setRate(cls.price_per_lesson === null ? "" : String(cls.price_per_lesson));
    setCategoryId(cls.category_id ?? "");
    setCapacity(cls.capacity == null ? "" : String(cls.capacity));
    setColour(cls.colour);
    setSaveError(null);
    setEditingId(cls.id);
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
    if (!title || !coachId || !day || !startTime || !endTime || !locationId || (setsPrice && !rate)) {
      setSaveError("Please fill in all fields.");
      return;
    }
    const picked = locations.find((l) => l.id === locationId);
    if (!picked) {
      setSaveError("Please choose a location.");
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
    setSaving(true);
    setSaveError(null);

    const payload = {
      title,
      coach_id: coachId,
      day_of_week: day,
      start_time: startTime,
      end_time: endTime,
      location_id: locationId,
      price_per_lesson: setsPrice ? parseFloat(rate) : 0,
      category_id: categoryId,
      capacity: capacityValue,
      colour,
    };

    const { error } = editingId
      ? await rpc.setClassTerms({
          p_class_id: editingId,
          p_title: title,
          p_day_of_week: day,
          p_start_time: startTime,
          p_end_time: endTime,
          p_location_name: picked.name,
          p_price_per_lesson: setsPrice ? parseFloat(rate) : null,
          p_coach_id: coachId,
          p_effective_from: correctInPlace ? null : todayInSg(),
          p_correct_in_place: correctInPlace,
          p_location_address: picked.address,
          p_location_id: locationId,
        })
      : await repo.insertClass({ ...payload, is_active: true });

    if (error) {
      setSaveError(error.message);
      setSaving(false);
      return;
    }

    if (editingId) {
      const { error: catErr } = await repo.updateClassMeta(editingId, {
        category_id: (categoryId || null)!,
        capacity: capacityValue,
        colour,
      });
      if (catErr) {
        setSaveError(`Saved, but the category, capacity and colour were not: ${catErr.message}`);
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
    loadCategories,
    loadLocations,
    openNew,
    openEdit,
    handleSubmit,
  };
}
