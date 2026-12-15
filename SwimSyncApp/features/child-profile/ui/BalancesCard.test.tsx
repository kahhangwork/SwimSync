import React from "react";
import { render, screen, within } from "@testing-library/react-native";
import { BalancesCard } from "./BalancesCard";
import type { ChildDetail } from "../types";
import type { StudentCoverage } from "@/lib/packageCoverage";

type ReactTestInstance = ReturnType<typeof screen.getByText>;

function child(over: Partial<ChildDetail> = {}): ChildDetail {
  return {
    id: "kid-A",
    full_name: "Anna Tan",
    date_of_birth: null,
    gender: null,
    level_label: null,
    level_note: null,
    level_skills: [],
    skill_grades: {},
    scale: [],
    notes: null,
    assignment_status: "assigned",
    is_active: true,
    classes: [],
    outstanding_amount: 120,
    credit_balance: 35.5,
    ...over,
  };
}

function cov(coverage: StudentCoverage["coverage"], lessonsRemaining: number | null): StudentCoverage {
  return { parentId: "parent-1", tenantId: "tA", coverage, lessonsRemaining, packageId: null };
}

function hostAncestor(el: ReactTestInstance, n: number): ReactTestInstance {
  let node = el;
  while (n > 0) {
    node = node.parent!;
    if (typeof node.type === "string") n--;
  }
  return node;
}

function boxOf(label: string) {
  return within(hostAncestor(screen.getByText(label), 1));
}

const COVERAGE_COPY = /lesson|Ad-hoc|Package|Mixed/;

describe("BalancesCard", () => {
  it("each box shows exactly its own amount", () => {
    render(<BalancesCard child={child()} coverage={undefined} />);
    expect(boxOf("Outstanding").getByText("S$120.00")).toBeTruthy();
    expect(boxOf("Outstanding").queryByText("S$35.50")).toBeNull();
    expect(boxOf("Credit Balance").getByText("S$35.50")).toBeTruthy();
    expect(boxOf("Credit Balance").queryByText("S$120.00")).toBeNull();
  });

  it("S$0.00 outstanding still renders both boxes", () => {
    render(<BalancesCard child={child({ outstanding_amount: 0 })} coverage={undefined} />);
    expect(boxOf("Outstanding").getByText("S$0.00")).toBeTruthy();
    expect(boxOf("Credit Balance").getByText("S$35.50")).toBeTruthy();
  });

  it("package coverage with 1 lesson left", () => {
    render(<BalancesCard child={child()} coverage={cov("package", 1)} />);
    expect(screen.getByText("Package — 1 lesson left · shared across the family")).toBeTruthy();
  });

  it("mixed coverage with 3 lessons left", () => {
    render(<BalancesCard child={child()} coverage={cov("mixed", 3)} />);
    expect(screen.getByText("Mixed — 3 lessons left · some classes bill per lesson")).toBeTruthy();
  });

  it("ad-hoc coverage", () => {
    render(<BalancesCard child={child()} coverage={cov("ad_hoc", null)} />);
    expect(screen.getByText("Ad-hoc — billed per lesson")).toBeTruthy();
  });

  it("unknown coverage renders no coverage line", () => {
    render(<BalancesCard child={child()} coverage={undefined} />);
    expect(screen.queryByText(COVERAGE_COPY)).toBeNull();
  });
});
