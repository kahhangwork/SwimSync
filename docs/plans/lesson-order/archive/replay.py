import random
import re
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

from compare import FIXTURES, HERE, WORKERS, copy_of_source, database, psql
from .histories import history

PART = 75
MODES = ("quiet", "full", "money", "late")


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


if __name__ == "__main__":
    count, seed = (int(x) for x in (sys.argv[1:] + ["300", "1"][len(sys.argv) - 1:]))
    sys.exit(1 if compare_all(count, seed) else 0)
