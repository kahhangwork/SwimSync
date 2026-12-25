import os
import pathlib
import random
import re
import subprocess
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from statistics import median

sys.dont_write_bytecode = True
from histories import history

HERE = pathlib.Path(__file__).resolve().parent
SUPABASE = HERE.parents[2] / "supabase"
MIGRATION = "20261226000900_pay_in_lesson_order"
CONTAINER = "supabase_db_" + re.search(r'^project_id = "(.+?)"', (SUPABASE / "config.toml").read_text(), re.M)[1]
FIXTURES = re.sub(r"^SELECT (plan|is)\(.*\n", "", (SUPABASE / "tests/absence_charging.test.sql").read_text().split("SAVEPOINT clean;")[0], flags=re.M)
MODES = ("quiet", "full", "money", "late")
SOURCE = os.environ.get("SOURCE_DATABASE", "postgres")
WORKERS, PART = int(os.environ.get("WORKERS", 6)), 75
PRODUCTION_PAGE_COST = 1.1


def shell(command):
    subprocess.run(["docker", "exec", CONTAINER, "bash", "-c", command], capture_output=True, check=True)


def psql(copy, sql, *options):
    done = subprocess.run(["docker", "exec", "-i", CONTAINER, "psql", "-X", "-q", "-At", "-U", "postgres", "-d", copy, *options], input=sql, capture_output=True, text=True)
    return done.stdout, done.stderr


def contents(copy):
    return psql(copy, """SELECT 'function', count(*) FROM pg_proc WHERE pronamespace IN ('public'::regnamespace, 'private'::regnamespace)
UNION ALL SELECT 'table', count(*) FROM pg_class WHERE relnamespace IN ('public'::regnamespace, 'private'::regnamespace)
UNION ALL SELECT 'trigger', count(*) FROM pg_trigger WHERE tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace IN ('public'::regnamespace, 'private'::regnamespace, 'auth'::regnamespace))
UNION ALL SELECT 'row of attendance', count(*) FROM public.attendance""")[0]


@contextmanager
def database(name, like=None):
    copy = f"lesson_order_{os.getpid()}_{name}"
    shell(f"createdb -U supabase_admin -O postgres {'-T ' + like if like else ''} {copy} && psql -X -q -U supabase_admin -d {copy} -c 'ALTER DATABASE {copy} SET random_page_cost = {PRODUCTION_PAGE_COST}'")
    try:
        yield copy
    finally:
        shell(f"dropdb -U supabase_admin --if-exists --force {copy}")


@contextmanager
def copy_of_source(name, new_rule=True):
    with database(name) as copy:
        shell(f"pg_dump -U supabase_admin {SOURCE} | psql -X -q -U supabase_admin -d {copy} > /dev/null 2>&1 || true")
        if contents(copy) != contents(SOURCE):
            sys.exit(f"{copy} is not a complete copy of {SOURCE}")
        set_rule(copy, new_rule)
        yield copy


def set_rule(copy, new):
    def has_rule():
        return psql(copy, "SELECT count(*) FROM pg_proc WHERE proname = 'work_out_lessons'")[0].strip() == "1"
    if has_rule() != new:
        file = SUPABASE / (f"migrations/{MIGRATION}.sql" if new else f"rollback/{MIGRATION}_DOWN.sql")
        errors = psql(copy, file.read_text(), "-1", "-v", "ON_ERROR_STOP=1")[1]
        if has_rule() != new:
            sys.exit(f"{file.name} changed nothing: {errors[:300]}")


def compare(job):
    mode, part, count, seed, base = job
    rng, broken = random.Random(f"{seed}/{mode}/{part}"), []
    script, expected, steps, promises = [FIXTURES, (HERE / "setup.sql").read_text()], {}, {}, Counter()
    for n in range(count):
        sql, answers = history(rng, mode, promises, broken)
        steps[n] = sql
        script.append("ROLLBACK TO start;")
        for i, line in enumerate(sql, 1):
            script.append(line[:-1] + (" \\g /dev/null" if line.startswith("SELECT") else ";"))
            script.append(f"SELECT pg_temp.stamp({i}) \\g /dev/null")
            if i in answers:
                expected[f"{n}.{i}"] = answers[i]
                script.append(f"SELECT 'step {n}.{i} ' || pg_temp.answers() || COALESCE(' WRONG ' || pg_temp.wrong(), '');")
        script.append(f"SELECT 'forecast {n} ' || pg_temp.forecast();")
    with database(f"{mode}_{part}", like=base) as copy:
        out, errors = psql(copy, "\n".join(script) + "\nROLLBACK;\n")

    got = dict(re.findall(r"^step (\S+) (.*)$", out, re.M))
    forecasts = re.findall(r"^forecast (\d+) (\d+) checked(?: \| (.*))?$", out, re.M)
    lists = re.findall(r"shown (\d+) (?:\| (.*))?$", errors, re.M)
    faults = [f"promise broken: {name}\n    {log}\n    {change}" for name, log, change in broken]
    faults += [line for line in errors.split("\n") if "ERROR" in line][:1]
    asked = sum(line.startswith("SELECT pg_temp.check(") for sql in steps.values() for line in sql)
    if len(forecasts) != count or not any(int(checked) for _, checked, _ in forecasts) or len(lists) != asked:
        faults.append(f"checked the forecasts of {len(forecasts)} of {count} histories, and {len(lists)} of {asked} Check marked lessons lists")
    faults += [f"Check marked lessons paid from another package than it showed: {moved}" for _, moved in lists if moved]
    faults += [f"history {n}, a parent is told the wrong thing: {wrong}" for n, _, wrong in forecasts if wrong]
    for step, answer in expected.items():
        if got.get(step) != answer:
            n, i = map(int, step.split("."))
            faults.append(f"history {step} differs\n    " + "\n    ".join(steps[n][:i]) + f"\n    rule.py:  {answer}\n    database: {got.get(step)}")
            break
    tried = Counter(histories=count, steps=len(expected), forecasts=sum(int(n) for _, n, _ in forecasts), listed=sum(int(n) for n, _ in lists), known=promises["known fault"])
    return mode, tried, [f"[{mode} {part}] {fault}" for fault in faults]


def compare_all(count, seed):
    with copy_of_source("base") as base, ThreadPoolExecutor(WORKERS) as pool:
        jobs = [(mode, part, min(PART, count - start), seed, base) for part, start in enumerate(range(0, count, PART)) for mode in MODES]
        results = list(pool.map(compare, jobs))
    for mode in MODES:
        tried = sum((r[1] for r in results if r[0] == mode), Counter())
        print(f"[{mode}] {tried['histories']} histories, {tried['steps']} steps, {tried['forecasts']} forecasts, {tried['listed']} lessons on Check marked lessons lists")
    print(f"{sum(r[1]['known'] for r in results)} times the known fault that the plan lists under Left out")
    faults = [fault for r in results for fault in r[2]]
    print("\n".join(faults) or "no difference")
    return len(faults)


ROUNDS, NOISE = 9, 1.03
ACTIONS = (
    ("Save a class of 10, normal families", "save_class(1, '2026-10-27')", 5),
    ("Save a class of 10, very big families", "save_class(2, '2026-10-27')", 5),
    ("Save an older day again, normal families", "save_class(1, '2026-10-06')", 5),
    ("Save an older day again, very big families", "save_class(2, '2026-10-06')", 5),
    ("Save a class of 10, school that doesn't charge", "save_class(1, '2026-10-27'), off", 5),
    ("Forecast of 16 lessons, normal family", "ask_forecast(1)", 9),
    ("Forecast of 16 lessons, very big family", "ask_forecast(2)", 9),
    ("Void a day for 350 children", "mark_day_holiday('d7000000-0000-0000-0000-0000000000a0', '2026-10-20')", 1),
    ("Restore that day", "restore_day_holiday('d7000000-0000-0000-0000-0000000000a0', '2026-10-20')", 1),
)


def speed():
    with copy_of_source("speed") as base:
        errors = psql(base, "BEGIN;\n" + FIXTURES.split("\n", 1)[1] + (HERE / "speed.sql").read_text())[1]
        errors = [line for line in errors.split("\n") if "ERROR" in line]
        if errors:
            sys.exit(errors[0])
        with database("before", like=base) as before, database("after", like=base) as after:
            set_rule(before, False)
            for copy in (before, after):
                shell(f"vacuumdb -U supabase_admin -z {copy}")
            slower = 0
            print(f"{'':50}{'before':>10}{'after':>10}{'change':>10}")
            for name, action, times in ACTIONS:
                rounds = []
                for n in range(ROUNDS):
                    pair = {copy: float(psql(copy, "SELECT time_it($do$" + action + "$do$, " + str(times) + ")")[0]) for copy in ((before, after) if n % 2 else (after, before))}
                    rounds.append((pair[before], pair[after]))
                old, new, ratio = median(r[0] for r in rounds), median(r[1] for r in rounds), median(r[1] / r[0] for r in rounds)
                slower += ratio > NOISE
                print(f"{name:50}{old:>7.1f} ms{new:>7.1f} ms{ratio - 1:>+10.0%}" + ("  SLOWER" if ratio > NOISE else ""))
            return slower


if __name__ == "__main__":
    if sys.argv[1:] == ["speed"]:
        sys.exit(1 if speed() else 0)
    else:
        count, seed = (int(x) for x in (sys.argv[1:] + ["300", "1"][len(sys.argv) - 1:]))
        sys.exit(1 if compare_all(count, seed) else 0)
