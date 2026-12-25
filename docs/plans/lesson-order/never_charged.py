import random
import re
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

sys.dont_write_bytecode = True
from compare import FIXTURES, HERE, MIGRATION, SUPABASE, WORKERS, copy_of_source, database, psql, set_rule

PARTS = 12
DATES = ("2026-08-25", "2026-09-01", "2026-09-08", "2026-10-06")
MONTHS = ("2026-08", "2026-09")
CLASSES = ("nine", "eleven", "private")
KIDS = ("ava", "ben", "cai")
GROUPS = KIDS + ("ava,ben", "ava,ben,cai")
STATUSES = ("present",) * 5 + ("absent",) * 4 + ("cancelled_rain", "cancelled_coach", "trial_paid", "holiday")
ACTIONS = dict(mark=52, sell=8, restore=7, void=6, bill_month=6, check=6, costs=4, settle=3, extend=3, erase=3, message=3, late_message=2, cancel=2, start=2, type=2, link=2,
               relink=2, seal=2, trial=2, makeup=2, unlink=1, undo=1, school=1, start_at=1, end_date=1, move=1)
SAME_IDS = """CREATE SEQUENCE public.same_ids;
CREATE FUNCTION public.same_id() RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$ SELECT md5('n' || nextval('public.same_ids'))::uuid $$;
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT c.table_schema, c.table_name, c.column_name FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
            WHERE t.table_type = 'BASE TABLE' AND c.table_schema IN ('public', 'private') AND c.column_default ~ 'gen_random_uuid|uuid_generate' LOOP
    EXECUTE format('ALTER TABLE %I.%I ALTER COLUMN %I SET DEFAULT public.same_id()', r.table_schema, r.table_name, r.column_name);
  END LOOP;
END $$;"""


def setup():
    text = (HERE / "setup.sql").read_text()
    guards_off, helpers = text.index("ALTER TABLE attendance DISABLE TRIGGER"), text.index("CREATE FUNCTION pg_temp.pk(")
    checks, start = text.index("CREATE FUNCTION pg_temp.wrong()"), text.index("SELECT pg_temp.as_user(")
    return text[:guards_off] + text[helpers:checks] + text[start:] + (HERE / "never_charged.sql").read_text()


def call(name, *values):
    return f"{name}(" + ", ".join("NULL" if v is None else str(v) if isinstance(v, (int, float)) else f"'{v}'" for v in values) + ")"


def history(rng):
    steps, sold = [], 0
    for _ in range(rng.randint(12, 30)):
        name = rng.choices(tuple(ACTIONS), tuple(ACTIONS.values()))[0]
        if not sold and name in ("cancel", "start", "extend", "check", "end_date", "move"):
            name = "mark"
        day, cls, kid, pack = rng.choice(DATES), rng.choice(CLASSES), rng.choice(KIDS), rng.randint(1, max(sold, 1))
        sold += name == "sell"
        steps.append(call(name, *{
            "mark": (cls, day, rng.choice(GROUPS), rng.choice(STATUSES)),
            "sell": (sold, rng.choice((1, 2, 5)), rng.choice(("dated", "dated", "short")), rng.choice((None, None, None, "ava")), rng.choice(("P1", "P1", "P2")), rng.choice((0, 1.5, 2.5)), rng.choice((0, 1, 2))),
            "void": (day,), "restore": (day,), "bill_month": (rng.choice(("P1", "P1", "P2")), rng.choice(MONTHS)), "seal": (rng.choice(MONTHS),),
            "check": (pack, DATES[0], day), "cancel": (pack,), "extend": (pack,), "end_date": (pack,), "start": (pack, rng.choice((0, 1.5, 2.5))), "move": (pack, rng.choice(KIDS[:2])),
            "type": (cls, rng.choice(("group", "priv"))), "settle": (kid, day), "relink": (kid, rng.choice(("P1", "P2"))), "start_at": (rng.choice(("08:30", "10:30")),),
            "trial": (kid, cls, day), "makeup": (kid, cls, day), "costs": (kid,), "link": (kid,), "unlink": (kid,), "school": (kid,),
        }.get(name, (cls, day, kid))))
    return steps


def play(job):
    part, new_rule, count, seed, undo_halfway, base = job
    rng, script = random.Random(f"{seed}/{part}"), [FIXTURES, setup()]
    undo = (SUPABASE / f"rollback/{MIGRATION}_DOWN.sql").read_text()
    for n in range(part, count, PARTS):
        steps = history(rng)
        script.append("ROLLBACK TO ready;\nSELECT setval('public.same_ids', 1) \\g /dev/null")
        for i, step in enumerate(steps, 1):
            if new_rule and undo_halfway and i == len(steps) // 2 + 1:
                script.append(undo)
            script.append(f"SELECT 'step {n}.{i} ' || $s${step}$s$ || ' -> ' || pg_temp.tidy(pg_temp.go($go$SELECT pg_temp.{step}$go$));")
            script.append(f"SELECT pg_temp.stamp({i}) \\g /dev/null\nSELECT 'money ' || pg_temp.money();")
        script.append("SELECT 'table ' || t FROM pg_temp.tables() t;\nSELECT 'new tables used ' || pg_temp.new_tables_used();")
    with database(f"never_{part}_{'new' if new_rule else 'old'}", like=base) as copy:
        set_rule(copy, new_rule)
        out, errors = psql(copy, "\n".join(script) + "\nROLLBACK;\n")
    return out.strip().split("\n"), [line for line in errors.split("\n") if "ERROR" in line]


def main(count, seed, undo_halfway):
    with copy_of_source("never", new_rule=False) as base, ThreadPoolExecutor(WORKERS) as pool:
        if "ERROR" in (errors := psql(base, SAME_IDS)[1]):
            sys.exit(errors[:300])
        jobs = [(part, new, count, seed, undo_halfway, base) for part in range(PARTS) for new in (False, True)]
        results = list(pool.map(play, jobs))
    tried, faults = Counter(), []
    for part in range(PARTS):
        (before, before_errors), (after, after_errors) = results[2 * part:2 * part + 2]
        tried.update(re.sub(r" .*", "", line) for line in before)
        tried.update(f"{m[1]} {'done' if m[2] == 'ok' else 'refused'}" for line in before if (m := re.match(r"step \S+ (\w+)\(.* -> (\S+)", line)))
        faults += before_errors[:1] + after_errors[:1]
        if len(before) != len(after):
            faults.append(f"part {part}: {len(before)} lines before, {len(after)} after")
        for i, (old, new) in enumerate(zip(before, after)):
            if old != new:
                step = next((line for line in reversed(before[:i + 1]) if line.startswith("step")), "")
                faults.append(f"after {step}\n    before: {old}\n    after:  {new}")
                break
    never = [name for name in ACTIONS if name != "undo" and not tried[f"{name} done"]]
    if never:
        faults.append(f"never tried: {never}")
    print(f"{count} histories, {tried['step']} steps, {tried['table']} tables compared")
    print("\n".join(faults) or "no difference")
    return len(faults)


if __name__ == "__main__":
    words = [word for word in sys.argv[1:] if word != "halfway"]
    count, seed = words + ["600", "1"][len(words):]
    sys.exit(1 if main(int(count), seed, "halfway" in sys.argv) else 0)
