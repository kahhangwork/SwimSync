import datetime
import json
import sys
from collections import Counter
from pathlib import Path

MODES = ("legacy", "reviewed")
STAGES = ("generated", "correctedLedger")
LEDGER = ("invoices", "lines", "balances", "credits", "applications", "packages", "draws")
TOTALS = ("periods", "payments", "payouts", "paylines", "accounting")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def canonical(value):
    return json.dumps(value, sort_keys=True, allow_nan=False, separators=(",", ":"))


def rows(values, name):
    require(isinstance(values, list) and values and all(
        isinstance(row, (dict, list)) and row for row in values
    ), f"Missing or empty {name}")
    return Counter(map(canonical, values))


def snapshot(folder, side, revision, mode):
    path = Path(folder) / f"billing-{mode}-{side}" / "snapshot.json"
    data = json.loads(path.read_text())
    require((data["side"], data["revision"], data["mode"]) == (side, revision, mode),
            f"Wrong revision, side or mode in {path}")
    require([data[k] for k in ("confirmed", "corrected", "payroll", "paid")] == [3, 3, 1, 1],
            "Missing payment, correction or payroll exercise")
    require(len(data["marks"]) >= 240 and
            {"trial_free", "trial_paid", "absent", "cancelled_rain", "present"} <= {r["status"] for r in data["marks"]},
            "Incomplete attendance exercise")
    require(len(data["payments"]) == 3 and all(r[2] == "paid" for r in data["payments"]),
            "Missing confirmed payment")
    require(len(data["payouts"]) == 1 and data["payouts"][0][1] == "paid", "Missing paid payroll")
    require(len(data["accounting"]) == 2 and {r["month"] for r in data["accounting"]} == {"2026-09", "2026-10"},
            "Missing Accounting month")
    periods = {month: count for month, count, closed in data["periods"] if closed is True}
    require(len(data["periods"]) == 2 and set(periods) == {"2026-09", "2026-10"}, "Unsealed month")
    result = {key: rows(data[key], key) for key in TOTALS}
    for stage in STAGES:
        ledger = data[stage]
        require(Counter(i["month"] for i in ledger["invoices"]) == periods, "Invoice count disagrees with seal")
        require(all(c["ownership_valid"] is True and c["owner"] == c["family"] for c in ledger["credits"]),
                "Credit ownership differs from invoice family or school")
        for key in LEDGER:
            result[f"{stage}.{key}"] = rows(ledger[key], key)
    issued = Counter((i["family"], i["month"]) for i in data["generated"]["invoices"] if i["month"] == "2026-10")
    require(Counter((i["family"], i["billing_month"]) for i in data["created"]) == issued,
            "Missing or mismatched returned invoices")
    for bill in data["created"]:
        require(all(bill[key] is not None for key in ("gross", "net", "package", "referral", "credit",
                                                       "balance_adjustment", "due_date")), "Incomplete returned bill")
        rows(bill["items"], "returned lines")
        bill["items"].sort(key=canonical)
    result["created"] = rows(data["created"], "returned invoices")
    return datetime.date.fromisoformat(data["date"]), rows(data["marks"], "marks"), result


def compare(folder, live, head):
    changes = []
    print("Synthetic October 2026. Missed-lesson charges and referral discounts are off and need separate tests.")
    print("Fresh databases and direct attendance corrections. Verify migration backfills and the admin correction flow separately.")
    dates = set()
    for mode in MODES:
        before, marks, old = snapshot(folder, "live", live, mode)
        after, other_marks, new = snapshot(folder, "candidate", head, mode)
        dates.update([before, after])
        require(marks == other_marks, f"{mode}: attendance inputs differ")
        for name, previous in old.items():
            current = new[name]
            for label, diff in (("before", previous - current), ("after", current - previous)):
                for value in sorted(diff.elements()):
                    changes.append([mode, name, label, json.loads(value)])
        print(f"{mode}: {sum(sum(v.values()) for v in old.values())} baseline records")
    require(len(dates) == 1, "Comparison crossed Singapore midnight")
    for change in changes:
        print(canonical(change))
    print("DIFFERENCES" if changes else "IDENTICAL", live, head, min(dates))
    return changes


if __name__ == "__main__":
    try:
        differences = compare(*sys.argv[1:])
        if differences:
            print("Financial differences require review and explicit approval before deployment")
            sys.exit(1)
    except Exception as error:
        print(f"INCOMPLETE: {error}", file=sys.stderr)
        sys.exit(2)
