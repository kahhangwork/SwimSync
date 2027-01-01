import { AVA_PACK, FINS, sampleFamily, SCHOOL, STROKE, TODAY } from "../testing/sampleFamily";
import { familyOf, type FamilyRows } from "./family";
import { callName } from "./format";
import { homeNews, homeView } from "./homeView";
import { toPayCount } from "./money";
import { packsFor, priceRows } from "./packsFor";
import { costText } from "./costText";

jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: a pure rules test reached the real supabase client");
});

const TEN_AM = 600;
const build = (change: (r: FamilyRows) => void = () => {}, now = TEN_AM, today = TODAY) => {
  const rows = sampleFamily();
  change(rows);
  return familyOf(rows, today, now, "Mei Ling Tan");
};
const days = (f: ReturnType<typeof build>, child: string) => f.upcoming.filter((l) => l.childId === child).map((l) => l.date);
const at = (f: ReturnType<typeof build>, key: string) => f.upcoming.find((l) => l.key === key);
const session = (over: Partial<FamilyRows["sessions"][number]>) => ({
  class_id: "stroke", session_date: "2026-12-26", start_time: "09:00:00", end_time: "09:45:00",
  off_schedule_reason: null, cancelled_at: null, cancellation_reason: null, ...over,
});

describe("lessons coming up", () => {
  it("each child's class day for four weeks, earliest first", () => {
    const f = build();
    expect(days(f, "ava")).toEqual(["2026-12-26", "2027-01-02", "2027-01-09", "2027-01-16"]);
    expect(days(f, "ben")).toEqual(["2026-12-24", "2026-12-31", "2027-01-07", "2027-01-14"]);
    expect(f.upcoming.map((l) => l.date)).toEqual([...f.upcoming.map((l) => l.date)].sort());
  });

  it("a booking weeks away is the next lesson only for a family with no class, whose lessons in between are not known", () => {
    const cls = sampleFamily().parent.parent_students[0].students!.student_class_enrolments[0].classes!;
    const far = { student_id: "ben", session_date: "2027-02-06", classes: cls };
    const away = build((r) => {
      r.trials.push({ ...far, student_id: "cara" });
      r.parent.parent_students.push({ students: { ...r.parent.parent_students[1].students!, id: "cara", full_name: "Cara Tan", student_class_enrolments: [] } });
      const off = (class_id: string, days: string[]) => days.map((session_date) => session({ class_id, session_date, cancelled_at: "2026-12-22T10:00:00+08:00" }));
      r.sessions = [...off("stroke", ["2026-12-26", "2027-01-02", "2027-01-09", "2027-01-16"]), ...off("fins", ["2026-12-24", "2026-12-31", "2027-01-07", "2027-01-14"])];
    });
    expect(homeView(away)).toEqual({ kind: "none", why: "Every lesson in the next 4 weeks is cancelled." });
    const fresh = build((r) => {
      r.trials.push(far);
      r.parent.parent_students.forEach((p) => { p.students!.student_class_enrolments = []; });
    });
    expect(homeView(fresh)).toMatchObject({ kind: "next", lesson: { date: "2027-02-06" } });
    const told = build((r) => {
      r.trials.push(far);
      r.parent.parent_students.forEach((p) => { p.students!.student_class_enrolments = []; });
      r.notices.push({ id: "n", student_id: "ben", class_id: "stroke", session_date: "2027-02-06", source: "parent" });
    });
    expect(homeView(told)).toEqual({ kind: "none", why: "The school knows you'll miss every lesson booked so far." });
  });

  it("a booking further ahead shows for a child with no class yet; a child in a class keeps to four weeks, with no gap in between", () => {
    const cls = sampleFamily().parent.parent_students[0].students!.student_class_enrolments[0].classes!;
    const makeup = (student_id: string) => ({ student_id, session_date: "2027-02-13", category_id: "group", home_class_id: "fins", classes: cls });
    const f = build((r) => {
      r.parent.parent_students[1].students!.student_class_enrolments = [];
      r.packages[0].student_id = null;
      r.trials.push({ student_id: "ben", session_date: "2027-02-06", classes: cls });
      r.makeups.push(makeup("ben"), makeup("ava"));
    });
    expect(at(f, "ben:stroke:2027-02-06")!.cost).toEqual({ from: "trial" });
    expect(at(f, "ben:stroke:2027-02-13")!.cost).toEqual({ from: "ask" });
    expect(days(f, "ava")).toEqual(["2026-12-26", "2027-01-02", "2027-01-09", "2027-01-16"]);
  });

  it("a public holiday at the child's own school takes the lesson away, another school's does not", () => {
    expect(days(build((r) => r.holidays.push({ tenant_id: SCHOOL, holiday_date: "2027-01-02" })), "ava")).not.toContain("2027-01-02");
    expect(days(build((r) => r.holidays.push({ tenant_id: "other", holiday_date: "2027-01-02" })), "ava")).toContain("2027-01-02");
  });

  it("an extra lesson the school opened on a holiday still shows", () => {
    const f = build((r) => {
      r.holidays.push({ tenant_id: SCHOOL, holiday_date: "2026-12-25" });
      r.sessions.push(session({ session_date: "2026-12-25", off_schedule_reason: "Extra" }));
    });
    expect(at(f, "ava:stroke:2026-12-25")?.kind).toBe("extra");
  });

  it("a cancelled lesson shows once, with its reason, and costs nothing", () => {
    const off = build().upcoming.filter((l) => l.date === "2026-12-24");
    expect(off).toHaveLength(1);
    expect(off[0]).toMatchObject({ cancelled: true, reason: "Pool closed for maintenance", cost: null });
  });

  it("a child's classes read in the order of the week, and a pool with no address has none made up for it", () => {
    const f = build((r) => {
      const ava = r.parent.parent_students[0].students!;
      const add = (id: string, day: "monday" | "friday") =>
        ava.student_class_enrolments.push({ is_active: true, enrolled_at: "2026-08-01T09:00:00+08:00", classes: { ...STROKE, id, day_of_week: day as never, locations: { name: "Annexe", address: " ", notes: null as never } } });
      add("late", "friday");
      add("early", "monday");
    });
    expect(f.children[0].classes.map((c) => c.id)).toEqual(["early", "late", "stroke"]);
    expect(f.children[0].classes[0]).toMatchObject({ place: "Annexe", address: null });
  });

  it("nothing before the child joined the class, nor after leaving it", () => {
    const joined = build((r) => { r.parent.parent_students[0].students!.student_class_enrolments[0].enrolled_at = "2027-01-05T09:00:00+08:00"; });
    expect(days(joined, "ava")).toEqual(["2027-01-09", "2027-01-16"]);
    const left = build((r) => { r.parent.parent_students[0].students!.student_class_enrolments[0].is_active = false; });
    expect(days(left, "ava")).toEqual([]);
  });

  it("today's lesson: open before it starts, started once it has, gone when it ends or is marked", () => {
    const thursday = "2026-12-31";
    const on = (now: number, change?: (r: FamilyRows) => void) => at(build(change, now, thursday), `ben:fins:${thursday}`);
    expect(on(16 * 60 + 59)?.started).toBe(false);
    expect(on(17 * 60)?.started).toBe(true);
    expect(on(17 * 60 + 45)).toBeUndefined();
    const marked = (r: FamilyRows) => { r.past.push({ ...r.past[1], id: "now", session_date: thursday }); };
    expect(on(16 * 60, marked)).toBeUndefined();
  });

  it("a make-up in another class adds a lesson beside the child's own", () => {
    const f = build((r) => r.makeups.push({ student_id: "ava", session_date: "2026-12-31", category_id: "group", home_class_id: "stroke", classes: FINS }));
    expect(at(f, "ava:fins:2026-12-31")?.kind).toBe("makeup");
    expect(days(f, "ava")).toContain("2027-01-02");
  });

  it("a make-up costs what the child's own class costs, and its package cover is the one it was booked with", () => {
    const cost = (home_class_id: string, category_id: string) => {
      const f = build((r) => r.makeups.push({ student_id: "ava", session_date: "2026-12-31", category_id, home_class_id, classes: FINS }));
      return costText(at(f, "ava:fins:2026-12-31")!.cost!, f);
    };
    expect(cost("stroke", "private")).toBe("S$45.00, on December's invoice");
    expect(cost("a class this family may not read", "private")).toBe("Ask the school");
    expect(cost("a class this family may not read", "group")).toBe("1 lesson from Ava's package");
  });

  it("a make-up in a class the child has since joined costs that class's own price", () => {
    const f = build((r) => {
      const ben = r.parent.parent_students[1].students!;
      r.makeups.push({ student_id: ben.id, session_date: "2026-12-31", category_id: "private", home_class_id: "stroke", classes: FINS });
    });
    expect(costText(at(f, "ben:fins:2026-12-31")!.cost!, f)).toBe("S$40.00, on December's invoice");
  });

  it("…but the package it was booked with still pays for it", () => {
    const f = build((r) => {
      const ava = r.parent.parent_students[0].students!;
      const classes = { ...FINS, category_id: "private" };
      ava.student_class_enrolments.push({ ...ava.student_class_enrolments[0], classes });
      r.makeups.push({ student_id: "ava", session_date: "2026-12-31", category_id: "group", home_class_id: "stroke", classes });
    });
    expect(at(f, "ava:fins:2026-12-31")!.cost!.from).toBe("package");
    expect(at(f, "ava:fins:2027-01-07")!.cost!.from).toBe("invoice");
  });

  it("a past lesson names who taught it, even when it was not the class's own coach", () => {
    const f = build((r) => { r.coaches = r.coaches.filter((c) => c.lesson_session_id !== "p2").map((c) => (c.lesson_session_id === "p1" ? { ...c, coach_name: "Priya Nair" } : c)); });
    const coach = (id: string) => f.past.find((l) => l.sessionId === id)?.coach;
    expect(["p1", "p2", "p3"].map(coach)).toEqual(["Coach Priya Nair", "Your coach", "Coach Daniel Lim"]);
  });

  it("a class with no price yet is never shown as S$0.00", () => {
    const f = build((r) => { r.prices[1].price_per_lesson = 0; });
    expect(costText(at(f, "ben:fins:2026-12-31")!.cost!, f)).toBe("Ask the school");
    expect(priceRows(f)[1]).toMatchObject({ name: "Ben, Little Fins", rate: null });
  });

  it("a trial for a child in no class shows, with no price made up for it", () => {
    const f = build((r) => {
      r.parent.parent_students[0].students!.student_class_enrolments = [];
      r.trials.push({ student_id: "ava", session_date: "2026-12-26", classes: STROKE });
    });
    const trial = at(f, "ava:stroke:2026-12-26");
    expect(trial?.kind).toBe("trial");
    expect(costText(trial!.cost!, f)).toBe("Trial lesson. Ask the school");
  });

  it("the last package lesson after a trial is not promised, because a charged trial can take it", () => {
    const next = (change: (r: FamilyRows) => void) => {
      const f = build((r) => {
        r.trials.push({ student_id: "ava", session_date: "2026-12-26", classes: { ...STROKE, id: "try" } });
        change(r);
      });
      return at(f, "ava:stroke:2026-12-26")?.cost?.from;
    };
    expect(next((r) => { r.balances[0].live_lessons_remaining = 1; r.trials[0].classes!.start_time = "08:00:00"; })).toBe("ask");
    expect(next((r) => { r.balances[0].live_lessons_remaining = 2; r.trials[0].classes!.start_time = "08:00:00"; })).toBe("package");
    expect(next((r) => { r.balances[0].live_lessons_remaining = 1; r.trials[0].classes!.start_time = "11:00:00"; })).toBe("package");
  });

  it("a school with referrals off still shows the code, and promises nothing", () => {
    const f = build((r) => {
      r.schools[0].tenants = { ...r.schools[0].tenants!, referral_enabled: false };
      r.rewards = [{ tenant_id: SCHOOL, expires_at: null }];
    });
    expect(f.schools[0].referral).toEqual({ code: "REF-ER4BU", discount: false, onInvoices: false, off: null, rewards: 0 });
  });

  it("a discount is promised only when every package on sale gives one", () => {
    const promises = (own: number | null, product: number | null) =>
      build((r) => {
        r.schools[0].tenants = { ...r.schools[0].tenants!, referral_discount_type: own === null ? null : "amount", referral_discount_value: own };
        for (const p of r.products) Object.assign(p, { referral_discount_type: product === null ? null : "amount", referral_discount_value: product });
      }).schools[0].referral?.discount;
    expect([promises(null, null), promises(20, 0), promises(20, null), promises(null, 5)]).toEqual([false, false, true, true]);
    const mixed = build((r) => Object.assign(r.products[1], { referral_discount_type: "amount", referral_discount_value: 0 })).schools[0].referral;
    expect([mixed?.discount, mixed?.off]).toEqual([false, null]);
    const none = build((r) => { r.products = []; }).schools[0].referral;
    expect([none?.discount, none?.off]).toEqual([false, null]);
  });

  it("a reward that has expired is not promised", () => {
    const rewards = (expires_at: string | null) => build((r) => { r.rewards = [{ tenant_id: SCHOOL, expires_at }]; }).schools[0].referral?.rewards;
    expect(rewards(null)).toBe(1);
    expect(rewards("2026-12-23T10:01:00+08:00")).toBe(1);
    expect(rewards("2026-12-23T10:00:00+08:00")).toBe(0);
  });

  it("a notice belongs to one child, class and day", () => {
    const f = build((r) => r.notices.push({ id: "n1", student_id: "ava", class_id: "stroke", session_date: "2026-12-26", source: "parent" }));
    expect(f.upcoming.filter((l) => l.notice).map((l) => l.key)).toEqual(["ava:stroke:2026-12-26"]);
    expect(at(f, "ava:stroke:2026-12-26")).toMatchObject({ notice: { id: "n1", bySchool: false }, cost: null });
  });
});

describe("what a lesson costs", () => {
  it("from the child's package while lessons are left, then at the class price on that month's invoice", () => {
    const f = build((r) => { r.balances[0].live_lessons_remaining = 3; });
    const ava = f.upcoming.filter((l) => l.childId === "ava");
    expect(ava.map((l) => l.cost?.from)).toEqual(["package", "package", "package", "invoice"]);
    expect(costText(ava[3].cost!, f)).toBe("S$45.00, on January's invoice");
    expect(costText(ava[0].cost!, f)).toBe("1 lesson from Ava's package");
  });

  it("one child's package never pays for another, for another kind of class, or after its last day", () => {
    expect(build().upcoming.filter((l) => l.childId === "ben" && l.cost).every((l) => l.cost?.from === "invoice")).toBe(true);
    const wrongKind = build((r) => { r.packages[0].category_id = "private"; });
    expect(wrongKind.upcoming.filter((l) => l.childId === "ava").every((l) => l.cost?.from === "invoice")).toBe(true);
    const ends = build((r) => { r.packages[0].expires_on = "2027-01-05"; });
    expect(ends.upcoming.filter((l) => l.childId === "ava").map((l) => l.cost?.from)).toEqual(["package", "package", "invoice", "invoice"]);
  });

  it("the package that ends first is used first", () => {
    const f = build((r) => {
      r.packages.push({ ...AVA_PACK, id: "soon", expires_on: "2027-01-30" });
      r.balances.push({ ...r.balances[0], parent_package_id: "soon", live_lessons_remaining: 1 });
    });
    const used = f.upcoming.filter((l) => l.childId === "ava").map((l) => (l.cost?.from === "package" ? l.cost.packageId : null));
    expect(used).toEqual(["soon", "ava-pack", "ava-pack", "ava-pack"]);
  });

  it("a shared package pays for every child", () => {
    const f = build((r) => { r.packages[0].student_id = null; });
    expect(packsFor(f, f.children[1]).packs.map((p) => p.id)).toEqual(["ava-pack"]);
    expect(priceRows(f).map((p) => p.rate)).toEqual([35, 35]);
  });

  it("a child's own package pays before a shared one, even one that ends sooner", () => {
    const f = build((r) => {
      r.packages.push({ ...r.packages[0], id: "shared", student_id: null, expires_on: "2027-01-20" });
      r.balances[0].live_lessons_remaining = 1;
      r.balances.push({ ...r.balances[0], parent_package_id: "shared", live_lessons_remaining: 1 });
      r.sessions = [];
    });
    expect(at(f, "ben:fins:2026-12-24")?.cost).toEqual({ from: "package", packageId: "shared" });
    expect(at(f, "ava:stroke:2026-12-26")?.cost).toEqual({ from: "package", packageId: "ava-pack" });
    expect(packsFor(f, f.children[0]).packs.map((p) => p.id)).toEqual(["ava-pack", "shared"]);
    expect(priceRows(f)[0].name).toBe("Ava, from Ava's package");
  });

  it("the last lesson in a package is kept for an earlier lesson the coach has not marked", () => {
    const next = (change: (r: FamilyRows) => void, now = TEN_AM, today = TODAY) =>
      at(build((r) => { r.balances[0].live_lessons_remaining = 1; change(r); }, now, today), "ava:stroke:2027-01-02")?.cost?.from;
    const skip26 = (r: FamilyRows) => r.sessions.push(session({ cancelled_at: "2026-12-20T09:00:00+08:00", cancellation_reason: "Pool closed" }));
    expect(next(skip26)).toBe("package");
    expect(next((r) => { skip26(r); r.past = r.past.filter((l) => l.id !== "p1"); })).toBe("invoice");
    expect(next((r) => { skip26(r); r.past = r.past.filter((l) => l.id !== "p1"); r.holidays.push({ tenant_id: SCHOOL, holiday_date: "2026-12-19" }); })).toBe("package");
    expect(next(() => {}, 1200, "2026-12-26")).toBe("invoice");
    expect(build((r) => { r.past = []; }).upcoming.every((l) => l.date >= TODAY)).toBe(true);
  });

  it("a package with none left still shows as none left until it ends, and the next lesson is billed", () => {
    const f = build((r) => { r.balances[0].live_lessons_remaining = 0; });
    expect(packsFor(f, f.children[0]).packs.map((p) => p.left)).toEqual([0]);
    expect(packsFor(f, f.children[0]).priced.map((c) => c.id)).toEqual(["stroke"]);
    const ended = build((r) => { r.balances[0].live_lessons_remaining = 0; r.packages[0].expires_on = "2026-12-01"; });
    expect(packsFor(ended, ended.children[0]).packs).toEqual([]);
  });

  describe("the last shared lessons, when more children swim that day", () => {
    const sameDay = (left: number, change: (r: FamilyRows) => void = () => {}, now = TEN_AM, today = TODAY) =>
      build((r) => {
        r.packages[0].student_id = null;
        r.balances[0].live_lessons_remaining = left;
        const late = { ...STROKE, id: "late", start_time: "11:00:00", end_time: "11:45:00" };
        r.parent.parent_students[1].students!.student_class_enrolments = [{ is_active: true, enrolled_at: "2026-12-21T09:00:00+08:00", classes: late }];
        r.prices.push({ ...r.prices[0], class_id: "late" });
        r.sessions = [];
        change(r);
      }, now, today);
    const says = (f: ReturnType<typeof build>, key: string) => costText(at(f, key)!.cost!, f);
    const SAT = "2026-12-26";

    it("neither child is told the package pays, and both see the price one of them will owe", () => {
      const f = sameDay(1);
      const text = "1 lesson left for 2 lessons on Saturday. If both attend, one will cost S$45.00.";
      expect([says(f, `ava:stroke:${SAT}`), says(f, `ben:late:${SAT}`)]).toEqual([text, text]);
      expect(says(f, "ava:stroke:2027-01-02")).toBe("S$45.00, on January's invoice");
    });

    it("shows both prices when they differ, and no price when one is not set", () => {
      const priced = (price: number) => sameDay(1, (r) => { r.prices.find((p) => p.class_id === "late")!.price_per_lesson = price; });
      expect(says(priced(50), `ava:stroke:${SAT}`)).toBe("1 lesson left for 2 lessons on Saturday. If both attend, one will cost S$45.00 or S$50.00.");
      const unset = sameDay(1, (r) => { r.prices.find((p) => p.class_id === "stroke")!.price_per_lesson = 0; });
      expect(says(unset, `ben:late:${SAT}`)).toBe("1 lesson left for 2 lessons on Saturday. If both attend, one will be charged. Ask the school for the price.");
    });

    it("says will be left when earlier lessons use some first", () => {
      const f = sameDay(3);
      expect(says(f, `ava:stroke:${SAT}`)).toBe("1 lesson from your package");
      expect(says(f, "ava:stroke:2027-01-02")).toBe("1 lesson will be left for 2 lessons on Saturday. If both attend, one will cost S$45.00.");
    });

    it("counts three lessons that day", () => {
      const third = (r: FamilyRows) => r.makeups.push({ student_id: "ben", session_date: SAT, category_id: "group", home_class_id: "late", classes: { ...STROKE, id: "third", start_time: "14:00:00", end_time: "14:45:00" } });
      expect(says(sameDay(1, third), `ben:third:${SAT}`)).toBe("1 lesson left for 3 lessons on Saturday. If all 3 go ahead, 2 will cost S$45.00 each.");
    });

    it("is decided when there is enough, when one child is away, and when only one child swims", () => {
      expect(says(sameDay(2), `ben:late:${SAT}`)).toBe("1 lesson from your package");
      const away = sameDay(1, (r) => r.notices.push({ id: "n", student_id: "ava", class_id: "stroke", session_date: SAT, source: "parent" }));
      expect(says(away, `ben:late:${SAT}`)).toBe("1 lesson from your package");
      const oneChild = sameDay(1, (r) => {
        const [ava, ben] = r.parent.parent_students.map((p) => p.students!);
        ava.student_class_enrolments.push(...ben.student_class_enrolments);
        ben.student_class_enrolments = [];
      });
      expect([says(oneChild, `ava:stroke:${SAT}`), says(oneChild, `ava:late:${SAT}`)]).toEqual(["1 lesson from your package", "S$45.00, on December's invoice"]);
    });

    it("an unpriced lesson still counts, whichever comes first", () => {
      const unset = sameDay(1, (r) => { r.prices.find((p) => p.class_id === "late")!.price_per_lesson = 0; });
      const text = "1 lesson left for 2 lessons on Saturday. If both attend, one will be charged. Ask the school for the price.";
      expect([says(unset, `ava:stroke:${SAT}`), says(unset, `ben:late:${SAT}`)]).toEqual([text, text]);
    });

    it.each([
      ["has charged for missed lessons, so it pays in lesson order", [{ tenant_id: SCHOOL, enabled: false, notice_hours: 4 }, { tenant_id: SCHOOL, enabled: true, notice_hours: 4 }]],
      ["has settings that could not be read", null],
    ])("keeps the usual forecast for a school that %s", (_why, terms) => {
      const f = sameDay(1, (r) => { r.terms = terms; });
      expect([says(f, `ava:stroke:${SAT}`), says(f, `ben:late:${SAT}`)]).toEqual(["1 lesson from your package", "S$45.00, on December's invoice"]);
    });

    it("keeps the usual forecast when another package could pay", () => {
      const f = sameDay(1, (r) => {
        r.packages.push({ ...r.packages[0], id: "ava-own", student_id: "ava" });
        r.balances.push({ ...r.balances[0], parent_package_id: "ava-own" });
      });
      expect([says(f, `ava:stroke:${SAT}`), says(f, `ben:late:${SAT}`)]).toEqual(["1 lesson from Ava's package", "1 lesson from your package"]);
    });

    it("stays undecided after the first lesson ends, until it is marked", () => {
      const noon = 10 * 60 + 30;
      expect(says(sameDay(1, undefined, noon, SAT), `ben:late:${SAT}`)).toContain("1 lesson left for 2 lessons");
      const marked = sameDay(0, (r) => { r.past.push({ ...r.past[0], id: "now", class_id: "stroke", session_date: SAT, attendance: [{ student_id: "ava", status: "present" as never }] }); }, noon, SAT);
      expect(says(marked, `ben:late:${SAT}`)).toBe("S$45.00, on December's invoice");
    });

    it("a child's own package is never undecided", () => {
      expect(says(sameDay(1, (r) => { r.packages[0].student_id = "ava"; }), `ben:late:${SAT}`)).toBe("S$45.00, on December's invoice");
    });
  });

  it("the price list follows who has a package", () => {
    expect(priceRows(build()).map((p) => [p.name, p.rate])).toEqual([["Ava, from the package", 35], ["Ben, Little Fins", 40]]);
  });
});

describe("money", () => {
  it("a parent who owes money is shown that amount, from the invoice's own total", () => {
    const f = build((r) => { Object.assign(r.invoices[0], { net_amount: 120, credit_applied: 40 }); });
    expect(f.bills.map((b) => [b.amount, b.state, b.what])).toEqual([[120, "due", "Ben, 4 lessons in November"]]);
    expect(toPayCount(f.bills)).toBe(1);
  });

  it("said to be paid is waiting and not counted; not received comes back to pay", () => {
    const claimed = build((r) => { r.invoices[0].paid_claimed_at = "2026-12-23T09:00:00+08:00"; });
    expect(claimed.bills[0].state).toBe("waiting");
    expect(toPayCount(claimed.bills)).toBe(0);
    const lost = build((r) => { r.invoices[0].not_received_at = "2026-12-23T09:00:00+08:00"; });
    expect(lost.bills[0].state).toBe("lost");
    expect(toPayCount(lost.bills)).toBe(1);
  });

  it("a package waiting for payment asks for the discounted amount and says what came off", () => {
    const f = build((r) => {
      Object.assign(r.packages[0], { status: "pending", amount_payable: 330, discount_amount: 20 });
      r.balances = [];
    });
    expect(f.bills[1]).toMatchObject({ kind: "package", amount: 330, discount: { off: 20, from: 350 }, what: "10 lessons for Ava" });
    expect(f.packs).toEqual([]);
  });

  it("a package with no known balance is an error, never 0 lessons left", () => {
    expect(() => build((r) => { r.balances = []; })).toThrow("no balance");
  });

  it("a miss that is on the bill was charged, so it counts as a lesson", () => {
    const f = build((r) => { r.invoices[0].invoice_items[0].attendance_status = "absent"; });
    expect(f.invoices[0].what).toBe("Ben, 4 lessons");
  });

  it("only charged lessons are counted in words, and every line is kept", () => {
    const f = build((r) => { r.invoices[0].invoice_items[0].attendance_status = "cancelled_rain"; });
    expect(f.invoices[0].what).toBe("Ben, 3 lessons");
    expect(f.invoices[0].lines).toHaveLength(4);
  });

  it("past payments: newest first, and a package carried over from before is not one", () => {
    expect(build().payments.map((p) => [p.title, p.amount])).toEqual([["Ava's 10 lessons", 350], ["October", 200], ["September", 160]]);
    expect(build((r) => { r.packages[0].carried_over_start = "2026-11-01"; }).payments.map((p) => p.title)).toEqual(["October", "September"]);
  });

  it("a paid package the school cancelled stays in past payments, marked cancelled, and is no longer one to use", () => {
    const f = build((r) => {
      Object.assign(r.packages[0], { status: "cancelled", cancelled_at: "2026-12-20T10:00:00+08:00" });
      r.balances = [];
    });
    expect(f.payments[0]).toMatchObject({ title: "Ava's 10 lessons", amount: 350, paidOn: "2026-11-28", cancelled: true, cancelledOn: "2026-12-20", reference: "PKG-2026-0031" });
    expect([f.packs, f.bills.filter((b) => b.kind === "package")]).toEqual([[], []]);
    const neverPaid = build((r) => { Object.assign(r.packages[0], { status: "cancelled", confirmed_at: null }); r.balances = []; });
    expect(neverPaid.payments.map((p) => p.title)).toEqual(["October", "September"]);
  });

  it("an invoice keeps the name it was issued with after the child is renamed", () => {
    const f = build((r) => { r.parent.parent_students[1].students!.full_name = "Benjamin Ong"; });
    expect(f.children.map((c) => c.fullName)).toContain("Benjamin Ong");
    expect(f.bills[0].what).toBe("Ben Tan, 4 lessons in November");
    expect(f.invoices[0].lines[0].child).toBe("Ben Tan");
  });

  it("a credit used in part keeps count of what is left, and shows on the invoice it came off", () => {
    const uses = (credit_applications: { invoice_id: string; amount: number; reversed_at: string | null }[], status = "available") =>
      build((r) => {
        r.credits.push({
          id: "c1", tenant_id: SCHOOL, reference_number: "CN-1", amount: 30, status, original_status: "present", corrected_status: "absent",
          student_id: "ben", student_name: "Ben Tan", invoice_id: "inv-sep", applied_to_invoice_id: status === "applied" ? "inv-oct" : null,
          invoice_items: { session_date: "2026-09-10" }, credit_applications,
        });
      });
    const part = uses([{ invoice_id: "inv-oct", amount: 20, reversed_at: null }, { invoice_id: "inv-nov", amount: 10, reversed_at: "2026-12-01T10:00:00Z" }]);
    expect(part.credits.map((c) => [c.amount, c.left])).toEqual([[30, 10]]);
    expect(part.invoices.find((i) => i.id === "inv-oct")!.creditsUsed.map((c) => c.id)).toEqual(["c1"]);
    expect(part.invoices.find((i) => i.id === "inv-nov")!.creditsUsed).toEqual([]);
    expect(uses([]).credits[0].left).toBe(30);
    expect(uses([], "applied").credits).toEqual([]);
    expect(uses([], "applied").invoices.find((i) => i.id === "inv-sep")!.corrections[0].left).toBe(0);
  });

  it("credit at a school the family has left is still shown, with nothing else from that school", () => {
    const left = (credit_balance: number) => build((r) => {
      r.parent.parent_tenant_balances = [{ tenant_id: "old", credit_balance }];
      r.schools.push({ ...r.schools[0], tenant_id: "old", is_active: false });
    });
    expect(left(40).schools.map((s) => [s.id, s.credit, s.active, s.referral !== null])).toEqual([[SCHOOL, 0, true, true], ["old", 40, false, false]]);
    expect(left(0).schools.map((s) => s.id)).toEqual([SCHOOL]);
  });

  it("a school the family left keeps its name while an old bill or package of theirs still shows", () => {
    const f = build((r) => {
      r.schools.push({ ...r.schools[0], tenant_id: "old", is_active: false });
      r.invoices[2].tenant_id = "old";
    });
    expect(f.schools.map((s) => s.id)).toEqual([SCHOOL, "old"]);
  });

  it("packages ending the same day are used in the order the school confirmed them", () => {
    const f = build((r) => {
      const add = (id: string, confirmed_at: string, category_id: string | null) => {
        r.packages.unshift({ ...AVA_PACK, id, student_id: null, confirmed_at, category_id });
        r.balances.unshift({ ...r.balances[0], parent_package_id: id, live_lessons_remaining: 1 });
      };
      r.packages = [];
      add("z-older", "2026-11-01T10:00:00+08:00", "group");
      add("a-newer", "2026-11-01T10:00:00.1+08:00", null);
    });
    expect(at(f, "ben:fins:2026-12-31")!.cost).toEqual({ from: "package", packageId: "a-newer" });
    expect(at(f, "ava:stroke:2026-12-26")!.cost).toEqual({ from: "package", packageId: "z-older" });
  });

  it("a school the family left sells them nothing, even while an old bill keeps its name", () => {
    const f = build((r) => {
      r.schools.push({ ...r.schools[0], tenant_id: "old", is_active: false });
      r.products.push({ ...r.products[0], id: "old-ten", tenant_id: "old", single_child: false });
      r.invoices[2].tenant_id = "old";
    });
    expect(f.schools.map((s) => s.id)).toEqual([SCHOOL, "old"]);
    expect(f.products.map((p) => p.id)).toEqual(["ten", "five"]);
  });

  it("a package with no end date is on sale only while the school charges for missed lessons", () => {
    const sold = (...on: boolean[]) =>
      build((r) => {
        Object.assign(r.products[0], { no_expiry: true });
        r.terms = on.map((enabled) => ({ tenant_id: SCHOOL, enabled, notice_hours: 4 }));
      }).products.map((p) => p.id);
    expect([sold(true), sold(true, false), sold(false, true), sold()]).toEqual([["ten", "five"], ["ten", "five"], ["five"], ["five"]]);
  });

  it("a rule that can't be read leaves packages with no end date out, and promises nothing about them", () => {
    const f = build((r) => {
      Object.assign(r.products[0], { no_expiry: true });
      r.terms = null;
    });
    expect([f.products.map((p) => p.id), f.schools[0].missHours, f.schools[0].lastMissHours, f.schools[0].referral?.discount]).toEqual([["five"], "unread", "unread", false]);
    expect(build((r) => { r.terms = null; }).schools[0].referral?.discount).toBe(true);
  });

  it("the invite promises an amount only when every package gives it", () => {
    expect(build().schools[0].referral?.off).toBe("S$20.00 off a package");
    expect(build((r) => { r.products[1].referral_discount_type = "amount"; r.products[1].referral_discount_value = 0; }).schools[0].referral?.off).toBeNull();
  });

  it("the school's own balance is the credit, each school apart", () => {
    const f = build((r) => {
      r.parent.parent_tenant_balances = [{ tenant_id: SCHOOL, credit_balance: 40 }, { tenant_id: "other", credit_balance: 15 }];
    });
    expect(f.schools.map((s) => [s.id, s.credit])).toEqual([[SCHOOL, 40]]);
  });
});

describe("the top of Home", () => {
  it("the first lesson that will happen, past cancelled and missed ones, which are listed under it", () => {
    const f = build((r) => r.notices.push({ id: "n1", student_id: "ava", class_id: "stroke", session_date: "2026-12-26", source: "parent" }));
    const view = homeView(f);
    expect(view.kind === "next" && view.lesson.key).toBe("ben:fins:2026-12-31");
    expect(homeNews(f).cancelled.map((l) => l.date)).toEqual(["2026-12-24"]);
    expect(homeNews(f).away.map((l) => l.date)).toEqual(["2026-12-26"]);
  });

  it("a new child waits for a class; no child asks for one", () => {
    const alone = (r: FamilyRows) => {
      r.parent.parent_students = [r.parent.parent_students[1]];
      r.parent.parent_students[0].students!.student_class_enrolments = [];
      Object.assign(r, { sessions: [], past: [] });
    };
    expect(homeView(build(alone))).toMatchObject({ kind: "waiting", child: "Ben" });
    expect(homeView(build((r) => { r.parent.parent_students = []; }))).toEqual({ kind: "noChildren", joined: true });
  });
});

describe("short names", () => {
  it.each([
    ["Ava Tan", ["Mei Ling Tan"], "Ava"],
    ["Tan Wei Ming", ["Tan Mei Ling"], "Wei Ming"],
    ["Tan Wei Ming", ["Lim Siew Hoon"], "Tan Wei Ming"],
    ["Danish Hakim bin Abdul Rahman", ["Abdul Rahman bin Ismail"], "Danish Hakim"],
    ["Priya d/o Kumar", [], "Priya"],
    ["Ava", ["Ava Tan"], "Ava"],
  ])("%s, with family %j, is %s", (name, family, short) => expect(callName(name, family)).toBe(short));

  it("two children who would read the same keep their full names", () => {
    const f = build((r) => { r.parent.parent_students[1].students!.full_name = "Ava bin Tan"; });
    expect(f.children.map((c) => c.name)).toEqual(["Ava bin Tan", "Ava Tan"]);
  });
});

it("a brother or sister with one name never turns a child's own name into a surname", () => {
  expect(callName("Ethan Tan", ["Claim Parent", "Ethan"])).toBe("Ethan Tan");
  expect(callName("Ethan Tan", ["Mei Tan", "Ethan"])).toBe("Ethan");
});
