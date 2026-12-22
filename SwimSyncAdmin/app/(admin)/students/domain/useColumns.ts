import { useEffect, useState } from "react";
import { studentColumns } from "../dao/students.repo";


export const labels = {
  age: "Age",
  gender: "Gender",
  dob: "DOB",
  level: "Level",
  parent: "Parent",
  postal: "Postal code",
  payment_tag: "Payment tag",
  package: "Package",
  left: "Left",
  expires: "Expires",
  status: "Status",
  class: "Class",
  coach: "Coach",
};
export const paymentColumns = ["payment_tag", "package", "left", "expires"];
export const defaults = ["postal"];

export function useColumns(tenant: string | null, packages: boolean) {
  const [hidden, setHidden] = useState(defaults);
  const [pending, busy] = useState(true);
  const [error, fail] = useState("");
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
  return { pending, hidden, save, error, packages };
}
