import { describe, it, expect, vi, beforeEach } from "vitest";


const { log } = vi.hoisted(() => ({ log: [] as unknown[][] }));

vi.mock("@/lib/supabase", () => {
  const chain: any = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") return undefined;
        return (...args: unknown[]) => {
          log.push([String(prop), ...args]);
          return chain;
        };
      },
    }
  );
  return { supabase: chain };
});

import { loadProducts, loadPurchases, loadRefunds } from "./packages.repo";
import { renewalCandidates } from "./packages.rpc";
import { ROW_LIMIT } from "../constants";

beforeEach(() => {
  log.length = 0;
});

describe("packages money reads", () => {
  it("loadPurchases reads every money column, newest first, capped", () => {
    loadPurchases();
    expect(log).toEqual([
      ["from", "parent_packages"],
      [
        "select",
        "id, parent_id, product_id, name, lesson_count, rate_per_lesson, total_value, amount_payable, discount_amount, value_remaining, status, confirmed_at, requested_at, start_date, expires_on, holiday_extension_days, cancel_extension_days, manual_extension_days, reference_number, offered_by, paid_claimed_at, superseded_by, public_token, student_id, carried_over_start, carried_over_lessons, students!student_id(full_name), class_categories(name), parents(profiles(full_name, email))",
      ],
      ["order", "status"],
      ["order", "requested_at", { ascending: false }],
      ["limit", ROW_LIMIT],
    ]);
  });

  it("loadProducts names the category FK (never bare — PGRST201) and reads holders", () => {
    loadProducts();
    expect(log).toEqual([
      ["from", "package_products"],
      [
        "select",
        "id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, is_active, single_child, class_categories!package_products_category_id_fkey(name), parent_packages(id, status)",
      ],
      ["order", "is_active", { ascending: false }],
      ["order", "name"],
    ]);
  });

  it("loadRefunds reads live (non-reversed) refunds only", () => {
    loadRefunds();
    expect(log).toEqual([
      ["from", "package_refunds"],
      ["select", "id, parent_package_id, amount, refunded_on, note"],
      ["is", "reversed_at", null],
    ]);
  });

  it("renewalCandidates calls package_renewal_candidates with no args", () => {
    renewalCandidates();
    expect(log).toEqual([["rpc", "package_renewal_candidates"]]);
  });
});
