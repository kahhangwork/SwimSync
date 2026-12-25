HOUR = {"nine": 9, "eleven": 11, "private": 13}
DATE = {1: "2026-08-25", 2: "2026-09-01", 3: "2026-09-08", 4: "2026-10-06"}
MONTH = {d: v[:7] for d, v in DATE.items()}
START = {0: "2026-08-19", 1.5: "2026-08-28", 2.5: "2026-09-04"}
SHORT_END = {0: 2.2, 1.5: 3.5, 2.5: 3.8}
EXTENDED = 4.5
NEVER = float("inf")
CLAIMS = ("charged_package", "charged_adhoc", "package_ended", "dated_package")


def when(sk):
    return (sk[0], HOUR[sk[1]])


class Family:
    def __init__(s):
        s.step, s.used, s.near, s.before = 0, True, set(), {}
        s.pk, s.links = {}, {"ava": "P1", "ben": "P1", "cai": "P2"}
        s.cat = {"nine": "group", "eleven": "group", "private": "priv"}
        s.st, s.f, s.hold, s.why, s.free = {}, {}, {}, {}, {}
        s.rets, s.closed, s.invoiced, s.billed, s.settled, s.ever = {}, set(), set(), set(), {}, set()
        s.voided, s.had, s.told, s.first_hours, s.hours, s.shortest, s.off = {}, set(), set(), 4, 4, 99, False
        s.sold_by, s.now = {}, (4, 10.5)

    def sell(s, n, size, kind="open", child=None, cat="group", parent="P1", start=0, conf=0):
        end = None if kind == "open" else 99 if kind == "dated" else SHORT_END[start]
        s.pk[n] = dict(sold_from=start, size=size, kind=kind, child=child, cat=cat, parent=parent, start=start, end=end, sold=end, moved=False, conf=conf, on=True)

    def live(s, p, kid):
        q = s.pk[p]
        return q["on"] and q["parent"] == s.links[kid] and q["child"] in (None, kid)

    def rank(s, p, end):
        q = s.pk[p]
        return (q["child"] is None, 10 ** 6 if end is None else 1000 + q["sold_from"] if end == 99 else end, q["conf"], p)

    def offered(s, sk, st, cat=None):
        day, cls, kid = sk
        cat = cat or s.cat[cls]
        out = []
        for p, q in s.pk.items():
            if q["parent"] != s.links[kid] or q["child"] not in (None, kid) or q["cat"] not in (None, cat) or q["start"] > day:
                continue
            if st == "A" and p not in s.sold_by[sk]:
                continue
            end = q["sold"] if st == "A" and when(sk) < s.now else q["end"]
            ended = end if end is not None and day > end else None
            usable = q["on"] and ended is None
            if st != "A" and not usable:
                continue
            out.append((s.rank(p, end), dict(p=p, start=q["start"], dated=st == "A" and end is not None, usable=usable, ended=ended)))
        return [e for _, e in sorted(out, key=lambda x: x[0])]

    def left(s, p):
        return s.pk[p]["size"] - sum(1 for v in s.hold.values() if v == p)

    def note(s, sk, st, step):
        s.f[sk] = dict(was=st, step=step, cat=s.cat[sk[1]], fam=s.links[sk[2]], list=s.offered(sk, st), final=None, own=None)

    def keep_old(s, sk):
        if sk not in s.f:
            s.f[sk] = dict(was=s.st[sk], step=0, cat=s.cat[sk[1]], fam=s.links[sk[2]], list=None, final=None, own=None)

    def give_back(s, sk, void):
        if sk not in s.hold:
            return
        src = next((i for i, r in s.rets.items() if r["by"] == sk), None)
        if src is not None:
            s.rets[src]["by"] = None
        s.rets[max(s.rets, default=0) + 1] = dict(p=s.hold.pop(sk), sk=sk, at=when(sk), kid=sk[2], step=s.step, void=void, src=src, by=None, miss=s.f[sk]["was"] == "A")

    def let_go(s, sk):
        s.hold.pop(sk, None)
        for r in s.rets.values():
            if r["by"] == sk:
                r["by"] = None

    def end_void(s, sk, back, stays_back=False):
        gone = {i for i, r in s.rets.items() if r["sk"] == sk and r["void"]}
        if stays_back:
            for i in gone:
                s.rets[i]["void"] = False
            return
        for r in s.rets.values() if not back else ():
            if r["src"] in gone:
                r["src"] = s.rets[r["src"]]["src"]
        while True:
            more = {i for i, r in s.rets.items() if r["src"] in gone} - gone
            if not more:
                break
            gone |= more
        for i in gone:
            del s.rets[i]

    def is_closed(s, sk):
        return MONTH[sk[0]] in s.closed or (s.links[sk[2]] == "P1" and MONTH[sk[0]] in s.billed)

    def is_settled(s, sk, after=-1):
        day, step = s.settled.get(sk[2], (0, 0))
        return day >= sk[0] and step > after

    def in_time(s, sk):
        return sk in s.told and (s.first_hours if when(sk) < s.now else min(s.first_hours, s.shortest)) <= 5

    def not_charged(s, sk):
        return s.off and when(sk) > s.now

    def name_free(s, sk, own=False):
        if sk not in s.free and not s.not_charged(sk):
            if s.links[sk[2]] is None:
                if not own:
                    s.free[sk] = "no_parent"
            elif s.in_time(sk):
                s.free[sk] = "notice_in_time"

    def paid_outside_since_void(s, sk):
        return s.is_settled(sk, s.voided.get(sk, -1))

    def take(s, sk, new):
        old = s.st.get(sk)
        if old in ("P", "T", "A"):
            s.keep_old(sk)
        f = s.f.get(sk)
        if new == "A":
            s.sold_by.setdefault(sk, set(s.pk))
        if new is None:
            s.st.pop(sk, None)
        else:
            s.st[sk] = new
        if new == "H" and old is not None:
            s.before[sk] = old
        elif old == "H":
            s.before.pop(sk, None)
        why = s.why.pop(sk, None) if new != "A" else s.why.get(sk)
        if new == "H":
            if old is None or old == "R":
                return
            held = s.hold.get(sk)
            f["own"] = dict(why=why or ("setting_off" if old == "A" else "attended"), p=held, dead=held is not None and not s.pk[held]["on"],
                            step=next((r["step"] + 1 for r in s.rets.values() if r["by"] == sk), 0))
            s.had.discard(sk)
            s.voided[sk] = s.step
            if held is not None:
                s.had.add(sk)
            s.give_back(sk, True)
            return
        before, back = old, False
        if old == "H":
            before = f["was"] if f else None
            back = f is not None and new == before
            if not back:
                s.end_void(sk, False)
        if back:
            own = f["own"]
            if own["p"] is not None and own["dead"] == s.pk[own["p"]]["on"]:
                f["final"] = None
            elif s.is_closed(sk) or s.is_settled(sk) or f["final"] or f["list"] is None or f["fam"] != s.links[sk[2]] or own["dead"] or (own["p"] is not None and s.pk[own["p"]]["parent"] != f["fam"]):
                f["final"], f["step"] = own["why"], own["step"]
                f["list"] = [] if own["p"] is None else [dict(p=own["p"], start=s.pk[own["p"]]["start"], dated=False, usable=True, ended=None)]
        if new not in ("P", "T", "A"):
            s.let_go(sk)
            s.f.pop(sk, None)
            return
        held = s.hold.get(sk)
        if new != "A":
            if back:
                s.end_void(sk, True, s.paid_outside_since_void(sk))
            else:
                s.note(sk, new, f["step"] if held is not None and before != new else s.step)
            return
        same = back and f["final"] and not s.paid_outside_since_void(sk)
        s.name_free(sk, same and f["list"])
        outside = s.is_settled(sk) and not same and not (back and f["final"] and sk in s.invoiced)
        free = s.free.get(sk) or ("setting_off" if s.not_charged(sk) else "settled_outside" if outside else None)
        if back:
            s.end_void(sk, True, bool(free))
            if when(sk) > s.now and not f["final"] and f["fam"] == s.links[sk[2]]:
                f["list"] = s.offered(sk, "A", f["cat"])
        else:
            s.note(sk, "A", f["step"] if held is not None else s.step)
        if free or (not back and held is not None and not s.live(held, sk[2])):
            s.let_go(sk)
        s.why[sk] = free or (s.f[sk]["final"] if back and s.f[sk]["final"] and not s.f[sk]["list"] else "package_ended")

    def mark(s, cls, day, kids, st):
        rows = [(day, cls, k) for k in kids]
        if not s.used:
            for sk in rows:
                old, s.st[sk] = s.st.get(sk), st
                if st not in ("P", "T"):
                    s.hold.pop(sk, None)
                elif old not in ("P", "T"):
                    p = next((e["p"] for e in s.offered(sk, "P") if s.left(e["p"]) >= 1), None)
                    if p is not None:
                        s.hold[sk] = p
            s.ever |= set(s.hold.values())
            return
        for changed in ([k for k in rows if k in s.st and s.st[k] != st], [k for k in rows if k not in s.st]):
            if changed:
                s.begin(changed)
                for sk in changed:
                    s.take(sk, st)
                s.deal(set(changed))

    def begin(s, changed):
        s.step += 1
        s.near = {s.links[k[2]] for k in changed} | {s.pk[s.hold[k]]["parent"] for k in changed if k in s.hold} | {s.pk[r["p"]]["parent"] for r in s.rets.values() if r["sk"] in changed}

    def open(s, sk, changed):
        st, f = s.st[sk], s.f.get(sk)
        if st not in ("P", "T", "A") or f is None or f["list"] is None or (sk not in changed and s.is_closed(sk)):
            return False
        if st == "A" and s.why.get(sk) not in CLAIMS + ("settled_outside",):
            return False
        if f["final"] and not (sk in changed and f["list"]):
            return False
        if not f["final"] and f["fam"] != s.links[sk[2]]:
            return False
        if sk in s.invoiced and not (st == "A" and sk in changed):
            return False
        if s.paid_outside_since_void(sk) if f["final"] else s.is_settled(sk):
            return False
        return bool(f["final"]) or sk not in s.hold or s.live(s.hold[sk], sk[2])

    def deal(s, changed=frozenset()):
        fam = {k for k in s.links if k in {c[2] for c in changed} or (s.links[k] is not None and s.links[k] in s.near)}
        opened = {sk for sk in s.st if sk[2] in fam and s.open(sk, changed)}
        since = [q["start"] for q in s.pk.values() if q["parent"] in {s.links[k] for k in fam}]
        for sk in s.st:
            if since and sk[2] in fam and s.st[sk] in ("P", "T", "A") and sk[0] > min(since):
                s.keep_old(sk)
        replaced = {r["src"] for r in s.rets.values()}
        taken, avail = {}, []
        left = {p: s.left(p) + sum(1 for sk, v in s.hold.items() if v == p and sk in opened) for p in s.pk}
        for i in sorted(s.rets, key=lambda i: (s.rets[i]["step"], i)):
            if i not in replaced and (s.rets[i]["by"] is None or s.rets[i]["by"] in opened) and left[s.rets[i]["p"]] >= 1:
                left[s.rets[i]["p"]] -= 1
                avail.append(i)
        s.over = any(v < 0 for v in left.values())
        uses = [(r["p"], r["at"], r["miss"], r["kid"], r["step"]) for r in s.rets.values()]
        uses += [(p, when(sk), s.st[sk] == "A", sk[2], NEVER) for sk, p in s.hold.items() if sk not in opened]
        last, own = {}, []
        for sk in sorted((k for k in s.st if s.st[k] in ("P", "T", "A", "H")), key=lambda k: (not (k in opened and s.f[k]["final"]), when(k), s.st[k] == "A", k[2])):
            f, st, w = s.f.get(sk) or dict(was=None, cat=s.cat[sk[1]], fam=s.links[sk[2]]), s.st[sk], when(sk)
            if sk not in opened:
                if st == "P" and sk not in s.hold:
                    own.append((w, sk[2], f["cat"]))
                continue
            paid, why, ended = None, "package_ended" if f["final"] else None, None
            for e in f["list"]:
                p = e["p"]
                r = next((i for i in reversed(avail) if s.rets[i]["p"] == p and i not in taken and s.rets[i]["step"] < f["step"]), None)
                can = e["usable"] and sk not in s.invoiced
                if can and not e["dated"] and (r is not None or left[p] >= 1) and (f["final"] or s.live(p, sk[2])):
                    if r is not None:
                        taken[r] = sk
                    else:
                        left[p] -= 1
                    paid, why = p, "charged_package"
                    if f["final"]:
                        uses.append((p, w, st == "A", sk[2], NEVER))
                    else:
                        last[p] = w
                    break
                if st != "A":
                    continue
                if can and e["dated"] and (r is not None or left[p] >= 1 or any(q == p and t > w and gone >= f["step"] for q, t, _, _, gone in uses)):
                    why = "dated_package"
                    break
                c = [(e["start"], 0)] + ([last[p]] if p in last else []) + [t for q, t, m, k, gone in uses if q == p and gone >= f["step"] and (t, m, k) < (w, True, sk[2])]
                if e["ended"] is not None and e["ended"] <= sk[0] and (left[p] >= 1 or r is not None):
                    c.append((e["ended"], 0))
                ended = max(c + ([ended] if ended else []))
            if st != "A":
                if paid is None and st == "P":
                    own.append((w, sk[2], f["cat"]))
            else:
                since = ended is not None and any(t > ended and t < w and k == sk[2] and c == f["cat"] for t, k, c in own)
                s.why[sk] = why or ("package_ended" if ended is not None and not since else "charged_adhoc")
            if paid is None:
                s.hold.pop(sk, None)
            else:
                s.hold[sk] = paid
        for i in avail:
            s.rets[i]["by"] = taken.get(i)
        s.ever |= set(s.hold.values())

    def erase(s, sk):
        s.begin([sk])
        s.let_go(sk)
        for d in (s.st, s.f, s.why, s.free, s.before, s.voided, s.sold_by):
            d.pop(sk, None)
        s.had.discard(sk)
        for r in s.rets.values():
            if r["sk"] == sk:
                r["sk"], r["kid"] = None, "~"
        s.deal({sk})

    def ahead(s, parent=None):
        ch = [sk for sk in sorted(s.st) if s.st[sk] == "A" and when(sk) > s.now and (parent is None or s.links[sk[2]] == parent)]
        if not ch:
            return
        s.begin(ch)
        for sk in ch:
            s.keep_old(sk)
            s.sold_by.setdefault(sk, set(s.pk))
            s.name_free(sk)
            f, free = s.f[sk], s.free.get(sk) or ("setting_off" if s.not_charged(sk) else None)
            if not free and s.is_settled(sk):
                continue
            if not f["final"] and f["fam"] == s.links[sk[2]]:
                f["list"] = s.offered(sk, "A", f["cat"])
            if free:
                s.give_back(sk, False)
            s.why[sk] = free or (s.why[sk] if s.why.get(sk) in CLAIMS else "package_ended")
        s.deal(set(ch))

    def end_date(s, p):
        q = s.pk[p]
        q["end"] = None if q["end"] is not None else q["sold"]
        s.ahead(q["parent"])

    def extend(s, p):
        s.pk[p]["end"] = s.pk[p]["sold"] = EXTENDED

    def message(s, sk):
        s.told.add(sk)
        if s.in_time(sk):
            s.undo(sk, "notice_in_time")

    def switch_off(s):
        s.off = True
        s.ahead()

    def new_hours(s):
        s.hours = 10 - s.hours
        s.shortest = min(s.shortest, s.hours)
        s.ahead()

    def undo(s, sk, why="undone"):
        s.begin([sk])
        s.free[sk] = why
        s.why[sk] = why
        s.give_back(sk, False)
        s.deal({sk})

    def void(s, day):
        ch = sorted((k for k in s.st if k[0] == day and s.st[k] != "H"), key=lambda k: (when(k), k[2]))
        s.begin(ch)
        for sk in ch:
            s.take(sk, "H")
        s.deal(set(ch))
        for sk in [(day, c, k) for c in ("nine", "eleven") for k in ("ava", "ben")]:
            s.st.setdefault(sk, "H")

    def restore(s, day):
        back = sorted((k for k in s.st if k[0] == day and s.st[k] == "H" and k in s.before), key=lambda k: (when(k), k[2]))
        for sk in [k for k in s.st if k[0] == day and s.st[k] == "H" and k not in s.before]:
            s.st.pop(sk)
        if back:
            s.begin(back)
            for sk in back:
                s.take(sk, s.before[sk])
            s.deal(set(back))

    def refuses(s, day, back):
        for sk in back:
            if s.st.get(sk) in ("P", "T") and sk not in s.hold and sk not in s.invoiced:
                billed = s.is_closed(sk) or s.is_settled(sk)
                covered = s.paid_outside_since_void(sk) if sk in s.had else s.is_settled(sk)
                if billed and not covered:
                    return True
        return False

    def check(s, p, days):
        now, drawn = {x: s.left(x) for x in s.pk}, {}
        shown = [sk for sk in s.st if s.st[sk] in ("P", "T") and sk[0] in days and sk not in s.hold and sk not in s.invoiced and not s.is_settled(sk)
                 and MONTH[sk[0]] not in s.closed and s.live(p, sk[2]) and any(e["p"] == p for e in s.offered(sk, "P"))]
        for sk in sorted(shown, key=lambda k: (k[0], k[2], HOUR[k[1]])):
            for e in s.offered(sk, "P"):
                if now[e["p"]] >= 1:
                    now[e["p"]] -= 1
                    drawn[sk] = e["p"]
                    break
        if drawn:
            s.hold.update(drawn)
            s.begin(list(drawn))
            for sk, p in drawn.items():
                s.note(sk, s.st[sk], s.step)
                s.f[sk]["list"] = [e for e in s.f[sk]["list"] if e["p"] == p]
            s.deal(set(drawn))
        return drawn

    def cancel(s, p):
        s.pk[p]["on"] = False

    def link(s, kid, parent):
        s.links[kid] = parent

    def unlink(s, kid):
        s.links[kid] = None
        ch = sorted((sk for sk in s.st if sk[2] == kid and s.st[sk] == "A" and s.why.get(sk) == "charged_adhoc" and sk not in s.invoiced), key=when)
        if s.used and ch:
            s.begin(ch)
            for sk in ch:
                s.free[sk] = s.why[sk] = "no_parent"
            s.deal(set(ch))

    def seal(s, month):
        s.closed.add(month)

    def settle(s, kid, day):
        s.settled[kid] = (day, s.step + 0.5)
        if day == 0:
            s.begin([(0, "nine", kid)])
            s.deal({(0, "nine", kid)})

    def answers(s):
        return {sk: (s.why.get(sk, "none") if s.st[sk] == "A" else "paid" if sk in s.hold else "adhoc", s.hold.get(sk)) for sk in s.st if s.st[sk] in ("P", "T", "A")}

    def text(s):
        a = s.answers()
        return " ".join(f"{DATE[k[0]][5:]}/{k[1]}/{k[2]}/{s.st[k]}/{a[k][0]}/{a[k][1] or '-'}" for k in sorted(a, key=lambda k: (when(k), k[2]))) \
            + " | " + " ".join(f"{p}:{s.left(p)}" for p in sorted(s.pk))
