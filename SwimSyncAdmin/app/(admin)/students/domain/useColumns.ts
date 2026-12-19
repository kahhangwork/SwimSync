import { useEffect, useState } from "react";
import { postcodes, studentColumns } from "../dao/students.repo";
import type { StudentRow } from "../types";

export const labels = {
  age: "Age",
  gender: "Gender",
  dob: "DOB",
  level: "Level",
  parent: "Parent",
  postal: "Postal code",
  package: "Package",
  left: "Left",
  expires: "Expires",
  status: "Status",
  class: "Class",
  coach: "Coach",
};
export const paymentColumns = ["package", "left", "expires"];
export const defaults = ["postal"];

export function useColumns(tenant: string | null, students: StudentRow[], packages: boolean) {
  const [hidden, setHidden] = useState(defaults);
  const [pending, busy] = useState(true);
  const [error, fail] = useState("");
  const [codes, store] = useState<Map<string, string[]> | null>(null);
  const [postalError, postalFail] = useState(false);
  const postal = !hidden.includes("postal");
  useEffect(() => {
    if (!tenant) return;
    let active = true;
    async function read(id: string) {
      const { data, error } = await studentColumns(id);
      if (!active) return;
      if (
        error ||
        !Array.isArray(data) ||
        data.some((x) => !Object.prototype.hasOwnProperty.call(labels, x))
      ) {
        fail("Could not load column choices. Showing defaults.");
      } else setHidden([...new Set(data)]);
      busy(false);
    }
    read(tenant).catch(() => {
      if (active) {
        fail("Could not load column choices. Showing defaults.");
        busy(false);
      }
    });
    return () => {
      active = false;
    };
  }, [tenant]);
  useEffect(() => {
    store(null);
    postalFail(false);
    if (!postal || !tenant || !students.length) return;
    let active = true;
    async function read(id: string) {
      const { data, error } = await postcodes(
        id,
        students.map((s) => s.id),
      );
      if (!active) return;
      if (error || !data) postalFail(true);
      else store(new Map(data.map((r) => [r.student_id, r.codes])));
    }
    read(tenant).catch(() => {
      if (active) postalFail(true);
    });
    return () => {
      active = false;
    };
  }, [tenant, postal, students]);
  async function save(next: string[]) {
    if (!tenant || pending) return false;
    busy(true);
    try {
      const { data, error } = await studentColumns(tenant, next);
      if (error || !data) throw error;
      setHidden(data);
      fail("");
      return true;
    } catch {
      fail("Could not save columns. Try again.");
      return false;
    } finally {
      busy(false);
    }
  }
  return { pending, hidden, save, error, codes, postalError, packages };
}
