from copy import deepcopy

from .rule import DATE, HOUR, MONTH, Family, when

DAYS, CLS, KIDS = (1, 2, 3, 4), ("nine", "eleven"), ("ava", "ben")
STATUS = {"T": "trial_paid", "P": "present", "A": "absent", "R": "cancelled_rain", "H": "holiday"}


def start_packs(x, rng, sql):
    k = rng.randrange(9)
    todo = {0: [(1,), (1,)], 1: [(5,)], 2: [(1,), (5,)], 3: [(3,), (1,)], 4: [(1, "open", "ava"), (1, "open", "ben")],
            5: [(2, "open", "ava"), (3,)], 6: [(2,), (2, "dated")], 7: [(1,)], 8: [(2, "short"), (2,)]}[k]
    for n, t in enumerate(todo, 1):
        sell(x, sql, n, *t, conf=n)


def sell(x, sql, n, size, kind="open", child=None, parent="P1", start=0, conf=0):
    x.sell(n, size, kind, child, "group", parent, start, conf or 1000 + n)
    sql.append(f"SELECT pg_temp.sell({n}, {size}, '{kind}', {repr(child) if child else 'NULL'}, '{parent}', {start}, {conf});")


def lit(sk):
    return f"'{sk[1]}', '{DATE[sk[0]]}', '{sk[2]}'"


def history(rng, mode, promises, broken):
    x, sql, out = Family(), [], []
    late = mode == "late"
    x.used = not late
    x.first_hours = x.hours = rng.choice((4, 4, 6))
    if rng.random() < 0.3:
        x.now = (4, 8.5)
        sql.append("SELECT pg_temp.start_at('08:30');")
    if late or x.hours != 4:
        sql.append("DELETE FROM absence_charge_terms;")
    if not late and x.hours != 4:
        sql.append("SELECT pg_temp.terms(true, 6, '2026-08-01 08:00+08');")
    sold, told, moved = 2, set(), set()
    log, queue = [], []
    if mode in ("full", "money") and rng.random() < 0.2:
        k, (d1, d2) = rng.choice(KIDS), sorted(rng.sample((1, 2, 3), 2))
        queue = [("mark", (d1, "nine", (k,), "P")), ("sell", "first"), ("mark", (d2, "nine", (k,), rng.choice("PPA"))), ("sell", "second")]
    elif late and rng.random() < 0.25:
        sell(x, sql, 1, 2, rng.choice(("open", "dated")), conf=1)
        queue = [("mark", (2, "nine", ("ava",), "P")), ("mark", (3, "nine", ("ava",), "P")), ("switch on", None), ("mark", (4, "nine", ("ava",), "A")),
                 ("void", 2), ("void", 3), ("mark", (1, "nine", ("ben",), "P")), ("seal", MONTH[1]), ("restore", 3)]
        queue = [step for step in queue if step[0] == "switch on" or rng.random() < 0.95]
    else:
        start_packs(x, rng, sql)

    def tally(name, ok, b=None, a=None):
        promises[name + (" ok" if ok else " MOVED")] += 1
        if not ok and len(broken) < 4:
            broken.append((name, " ; ".join(log), {k: (b.get(k), a.get(k)) for k in set(b) | set(a) if b.get(k) != a.get(k)}))

    def set_known_fault_aside(b, a):
        for k in b:
            f = x.f.get(k)
            if (b[k], a.get(k)) == (("package_ended", None), ("charged_adhoc", None)) and any(
                    e["ended"] is not None and any(r["p"] == e["p"] and r["at"] > when(k) and r["step"] >= f["step"] for r in x.rets.values()) for e in f["list"] or ()):
                promises["known fault"] += 1
                a[k] = b[k]

    def restored(d, back, b, a):
        if back and all(x.paid_outside_since_void(sk) for sk in back):
            tally("restored and paid outside", all(a[k][1] is None for k, v in b.items() if k[0] != d and v[1] is None), b, a)

    def mark(d, c, w, s):
        sql.append(f"SELECT pg_temp.mark('{c}', '{DATE[d]}', '{','.join(w)}', '{STATUS[s]}');")
        x.mark(c, d, w, s)

    steps = rng.randint(10, 24)
    voided = rng.choice(DAYS) if mode == "quiet" and rng.random() < 0.4 else None
    for i in range(steps):
        day = None
        if voided and i in (steps // 2, steps - 1):
            act, day = "void" if i < steps - 1 else "restore", voided
        elif queue:
            act, day = queue.pop(0)
        elif late and not x.used and i > 3 and rng.random() < 0.2:
            act = "switch on"
        elif mode == "quiet" or i < 4 or rng.random() < 0.55:
            act = "mark"
        elif not x.used:
            act = rng.choice(["type", "start", "sell", "seal", "unlink", "relink", "cancel"])
        else:
            common = ["undo", "undo", "message", "late message", "late message", "type", "link", "start", "move", "sell", "toggle", "toggle", "toggle", "check", "seal", "cancel", "unlink", "relink", "relink"]
            act = rng.choice(common + ["void", "void", "restore", "settle", "erase", "school", "notice", "end date", "extend", "switch off"] + (["invoice", "invoice", "invoice"] if mode == "money" else []))
        if act in ("check", "cancel") and not x.pk:
            continue
        b = x.answers()
        if act == "mark":
            d, c, w, s = day or (rng.choice(DAYS), rng.choice(CLS), rng.choice((("ava",), ("ben",), ("ava", "ben"))), rng.choice("AAAPPRR" if mode == "quiet" else "AAAAPPPRRRT"))
            if mode != "quiet" and x.used and not day and rng.random() < 0.06:
                s = "H"
            if any((d, c, k) in x.invoiced and "T" in (x.st[(d, c, k)], x.before.get((d, c, k)), s) for k in w):
                continue
            log.append(f"{d} {c} {'+'.join(w)} {s}")
            mark(d, c, w, s)
            a = x.answers()
            own = {(d, c, k) for k in w}
            fixed = {k: v for k, v in b.items() if k not in own and (MONTH[k[0]] in x.closed or k in x.invoiced)}
            tally("closed months and invoices", all(a.get(k) == v for k, v in fixed.items()), fixed, {k: a.get(k) for k in fixed})
        elif act == "late message":
            c = sorted(sk for sk, s in x.st.items() if s == "A" and sk not in told and sk[2] not in moved and (sk[0], HOUR[sk[1]] - 1) <= x.now)
            if not c:
                continue
            sk = rng.choice(c)
            told.add(sk)
            log.append(f"late message {sk}")
            sql.append(f"SELECT pg_temp.late_message({lit(sk)});")
        elif act in ("undo", "message"):
            c = sorted(sk for sk, v in b.items() if v[0] in ("charged_package", "charged_adhoc") and (act == "undo" or (sk not in told and sk[2] not in moved)))
            if not c:
                continue
            sk = rng.choice(c)
            if act == "message":
                told.add(sk)
            log.append(f"{act} {sk}")
            sql.append(f"SELECT pg_temp.{act}({lit(sk)});")
            x.undo(sk) if act == "undo" else x.message(sk)
            a = x.answers()
            b.pop(sk), a.pop(sk)
            set_known_fault_aside(b, a)
            tally(act, a == b, b, a)
        elif act == "void":
            d = day or rng.choice(sorted(k[0] for k in x.invoiced) if x.invoiced and rng.random() < 0.6 else DAYS)
            if any(k[0] == d and v == "H" for k, v in x.st.items()):
                continue
            blank = [(c, k) for c in CLS for k in KIDS if (d, c, k) not in x.st]
            if rng.random() < 0.6:
                for c, k in blank:
                    log.append(f"{d} {c} {k} R")
                    mark(d, c, (k,), "R")
                    out.append((len(sql), x.text()))
                b = x.answers()
            log.append(f"void {d}")
            sql.append(f"SELECT pg_temp.void('{DATE[d]}');")
            other_packages = any(sk[0] == d and x.st.get(sk) == "A" and when(sk) > x.now and f["list"] is not None and x.offered(sk, "A", f["cat"]) != f["list"] for sk, f in x.f.items())
            x.void(d)
            rest, a = {k: v for k, v in b.items() if k[0] != d}, x.answers()
            set_known_fault_aside(rest, a)
            tally("void", all(a.get(k) == v or (v[0] == "charged_adhoc" and a.get(k) == ("package_ended", None)) for k, v in rest.items()), rest, a)
            if not day and rng.random() < 0.5:
                out.append((len(sql), x.text()))
                keep = deepcopy(x)
                back = [k for k in x.st if k[0] == d and x.st[k] == "H"]
                x.restore(d)
                refused = x.refuses(d, back)
                log.append(f"restore {d}" + (" refused" if refused else ""))
                sql.append(f"SELECT pg_temp.restore('{DATE[d]}'" + (", 'HD003'" if refused else "") + ");")
                if refused:
                    x = keep
                else:
                    plain = lambda t: {k: ("free", None) if v[0] in ("none", "setting_off") or (x.links[k[2]] is None and v[0] in ("no_parent", "dated_package", "package_ended", "settled_outside")) else v for k, v in t.items()}
                    if not other_packages:
                        tally("void and restore", plain(x.answers()) == plain(b), plain(b), plain(x.answers()))
            elif not day and d < DAYS[-1] and not any(x.settled.get(k, (0, 0))[0] for k in KIDS) and rng.random() < 0.3:
                queue[:0] = [("settle", (k, d)) for k in KIDS] + [("restore", d)]
            elif not day and rng.random() < 0.7:
                queue[:0] = [(rng.choice(["settle", "settle", "cancel", "cancel", "seal", "link", "mark", "mark", "toggle", "void"]), None) for _ in range(rng.choice((1, 1, 2, 3)))] + [("restore", d)]
        elif act == "restore":
            d = [d for d in DAYS if any(k[0] == d and v == "H" for k, v in x.st.items())]
            if not d:
                continue
            d = day or rng.choice(d)
            keep = deepcopy(x)
            back = [k for k in x.st if k[0] == d and x.st[k] == "H"]
            x.restore(d)
            refused = x.refuses(d, back)
            log.append(f"restore {d}" + (" refused" if refused else ""))
            sql.append(f"SELECT pg_temp.restore('{DATE[d]}'" + (", 'HD003'" if refused else "") + ");")
            if refused:
                x = keep
            else:
                restored(d, back, b, x.answers())
        elif act == "toggle":
            c = [(d, k, w) for d in DAYS for k in CLS for w in KIDS if x.st.get((d, k, w), "R") == "R" and (d, k, w) not in x.invoiced]
            if not c:
                continue
            sk, s = rng.choice(c), rng.choice("AP")
            log.append(f"toggle {sk} {s}")
            mark(sk[0], sk[1], (sk[2],), s)
            out.append((len(sql), x.text()))
            mark(sk[0], sk[1], (sk[2],), "R")
            tally("slip and correct", x.answers() == b, b, x.answers())
        elif act == "check":
            p = day or rng.choice(sorted(x.pk))
            if not x.pk[p]["on"]:
                continue
            days = DAYS if day else rng.choice((DAYS, (1, 2), (2,), (3,), (3, 4)))
            log.append(f"check {p} {days}")
            sql.append(f"SELECT pg_temp.check({p}, '{DATE[days[0]]}', '{DATE[days[-1]]}');")
            drawn = x.check(p, days)
            a = x.answers()
            tally("paid from the package shown", all(a[k] == ("paid", p) for k, p in drawn.items()) and all(a[k] == v for k, v in b.items() if k not in drawn and (v[1] is not None or x.st[k] != "A")), b, a)
        elif act == "settle":
            k, d = day or (rng.choice(KIDS), rng.choice(DAYS[:3]))
            if k in moved and not any(sk[2] == k for sk in x.st):
                continue
            if not day and x.settled.get(k, (0, 0))[0]:
                d = 0
            log.append(f"settle {k} {d}")
            sql.append(f"SELECT pg_temp.settle('{k}', {repr(DATE[d]) if d else 'NULL'});")
            x.settle(k, d)
            if d:
                tally("paid outside", x.answers() == b, b, x.answers())
        elif act == "invoice":
            m = rng.choice(sorted(set(MONTH.values())))
            c = sorted(k for k, v in b.items() if v[0] in ("adhoc", "charged_adhoc") and MONTH[k[0]] == m and k not in x.invoiced and not x.is_settled(k)
                       and x.links[k[2]] == "P1")
            credit = any(k in x.invoiced and b.get(k, ("free",))[0] not in ("adhoc", "charged_adhoc") for k in x.invoiced)
            if m in x.billed or m in x.closed or not c or credit:
                continue
            x.billed.add(m)
            log.append(f"invoice {m} {c}")
            sql.append(f"SELECT pg_temp.bill('{m}', ARRAY[{', '.join(repr('/'.join((DATE[k[0]], k[1], k[2]))) for k in c)}]);")
            x.invoiced |= set(c)
            tally("invoice", x.answers() == b, b, x.answers())
        elif act == "erase":
            c = sorted(sk for sk in x.st if sk not in x.invoiced)
            if not c:
                continue
            sk = rng.choice(c)
            log.append(f"erase {sk}")
            sql.append(f"SELECT pg_temp.erase({lit(sk)});")
            x.erase(sk)
        elif act == "school":
            k = rng.choice(KIDS)
            moved ^= {k}
            log.append(f"school {k}")
            sql.append(f"SELECT pg_temp.school('{k}');")
        elif act == "switch off":
            if x.off or rng.random() < 0.5:
                continue
            log.append("switch off")
            sql.append("SELECT pg_temp.switch_off();")
            x.switch_off()
            tally("charging switched off", all(x.answers().get(k) == v for k, v in b.items() if when(k) < x.now), b, x.answers())
        elif act == "notice":
            if x.off:
                continue
            log.append("notice")
            sql.append("SELECT pg_temp.notice();")
            x.new_hours()
            tally("new notice hours", all(x.answers().get(k) == v for k, v in b.items() if when(k) < x.now), b, x.answers())
        elif act == "end date":
            c = sorted(p for p, q in x.pk.items() if q["on"] and q["kind"] != "open" and not q["moved"] and not (x.off and q["end"] is not None))
            if not c:
                continue
            p = rng.choice(c)
            log.append(f"end date {p}")
            sql.append(f"SELECT pg_temp.end_date({p});")
            x.end_date(p)
            tally("end date removed", all(x.answers().get(k) == v for k, v in b.items() if when(k) < x.now), b, x.answers())
        elif act == "extend":
            c = sorted(p for p, q in x.pk.items() if q["on"] and q["kind"] == "short" and q["end"] is not None and not q["moved"] and q["end"] < 4)
            if not c:
                continue
            p = rng.choice(c)
            log.append(f"extend {p}")
            sql.append(f"SELECT pg_temp.extend({p});")
            x.extend(p)
            tally("package extended", x.answers() == b, b, x.answers())
        elif act == "seal":
            m = [m for m in sorted(set(MONTH.values())) if m not in x.closed and m != MONTH[DAYS[-1]]]
            if not m:
                continue
            m = day or rng.choice(m)
            log.append(f"seal {m}")
            sql.append(f"SELECT pg_temp.seal('{m}');")
            x.seal(m)
        else:
            if act == "type":
                c = rng.choice(CLS)
                x.cat[c] = "priv" if x.cat[c] == "group" else "group"
                sql.append(f"SELECT pg_temp.type('{c}', '{x.cat[c]}');")
                log.append(f"type {c}")
            elif act == "link":
                k = rng.choice(KIDS)
                if x.links[k] in ("P3", None) or not x.used:
                    continue
                x.link(k, "P3")
                sql.append(f"SELECT pg_temp.link('{k}');")
                log.append(f"link {k}")
            elif act == "unlink":
                k = rng.choice(KIDS)
                if x.links[k] is None or any(sk[2] == k for sk in x.hold) or any(sk[2] == k for sk in x.invoiced):
                    continue
                x.unlink(k)
                sql.append(f"SELECT pg_temp.unlink('{k}');")
                log.append(f"unlink {k}")
                b = {q: v for q, v in b.items() if not (q[2] == k and v[0] == "charged_adhoc")}
                a = {q: v for q, v in x.answers().items() if q in b}
                tally("parent removed", a == b, b, a)
                out.append((len(sql), x.text()))
                continue
            elif act == "relink":
                k = rng.choice(KIDS)
                if x.links[k] is not None:
                    continue
                x.links[k] = rng.choice(("P1", "P1", "P3"))
                sql.append(f"SELECT pg_temp.relink('{k}', '{x.links[k]}');")
                log.append(f"relink {k} {x.links[k]}")
            elif act == "switch on":
                x.used = True
                sql.append(f"SELECT pg_temp.terms(true, {x.hours}, '2026-08-01 08:00+08');")
                log.append("switch on")
            elif act == "start":
                p, d = rng.choice(sorted(p for p, q in x.pk.items() if q["end"] == q["sold"]) or [None]), rng.choice((0, 1.5, 2.5))
                if p is None:
                    continue
                x.pk[p]["start"], x.pk[p]["moved"] = d, True
                sql.append(f"SELECT pg_temp.start({p}, {d});")
                log.append(f"start {p} {d}")
            elif act == "move":
                own = [p for p, q in sorted(x.pk.items()) if q["child"] and q["on"] and p not in x.ever]
                if not own or moved:
                    continue
                p = rng.choice(own)
                k = "ben" if x.pk[p]["child"] == "ava" else "ava"
                if x.pk[p]["parent"] != x.links[k]:
                    continue
                x.pk[p]["child"] = k
                sql.append(f"SELECT pg_temp.move({p}, '{k}');")
                log.append(f"move {p} {k}")
            elif act == "cancel":
                p = rng.choice(sorted(x.pk))
                if not x.pk[p]["on"]:
                    continue
                x.cancel(p)
                sql.append(f"SELECT pg_temp.cancel({p});")
                log.append(f"cancel {p}")
            else:
                if sold >= 6:
                    continue
                sold += 1
                parent = rng.choice(("P1", "P1", "P3"))
                kids = [k for k in KIDS if x.links[k] == parent and k not in moved]
                child = rng.choice([None, None] + kids)
                sell(x, sql, sold, rng.choice((1, 1, 2)), rng.choice(("open", "open", "dated", "short")), child, parent, rng.choice((0, 1.5)))
                if day == "second" or (x.used and not day and rng.random() < 0.6):
                    queue.append(("check", sold))
                log.append(f"sell {sold} {x.pk[sold]['size']} {x.pk[sold]['kind']} {child} {parent} {x.pk[sold]['start']}")
            tally({"switch on": "charging switched on", "relink": "parent added", "type": "new class type", "link": "new parent", "start": "new start date", "move": "package moved", "cancel": "package cancelled", "sell": "package bought"}[act],
                  x.answers() == b, b, x.answers())
        out.append((len(sql), x.text()))
        if getattr(x, "over", False) or any(x.left(p) < 0 for p in x.pk):
            tally("lessons add up", False, {}, {})
            break
    else:
        promises["lessons add up ok"] += 1
    if mode == "quiet":
        y = Family()
        y.pk = {p: dict(q) for p, q in x.pk.items()}
        for sk in sorted(x.st, key=lambda k: (when(k), x.st[k] == "A", k[2])):
            y.mark(sk[1], sk[0], (sk[2],), x.st[sk])
        tally("same as marked in order", x.answers() == y.answers(), y.answers(), x.answers())
    return sql, dict(out)
