import copy
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path

import report


class Comparison(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        ledger = {k: [{"amount": 1}] for k in report.LEDGER}
        ledger["invoices"] = [{"month": "2026-10", "family": "001", "net_amount": 30},
                              {"month": "2026-10", "family": "002", "net_amount": 60},
                              {"month": "2026-09", "family": "001", "net_amount": 25}]
        ledger["credits"] = [dict(family="001", owner="001", ownership_valid=True, amount=25)]
        created = [dict(family=f, billing_month="2026-10", net=n, gross=n, credit=0, package=0, referral=0,
                        balance_adjustment=0, due_date="2026-11-07", items=[dict(amount=n, student_id=f)])
                   for f, n in (("001", 30), ("002", 60))]
        for mode in report.MODES:
            for side in ("candidate", "live"):
                data = dict(side=side, revision=side, mode=mode, date="2026-12-29",
                            confirmed=3, corrected=3, payroll=1, paid=1,
                            marks=[dict(status=s) for s in ("trial_free", "trial_paid", "absent", "present", "cancelled_rain")] * 50,
                            generated=ledger, created=created, correctedLedger=copy.deepcopy(ledger),
                            periods=[["2026-09", 1, True], ["2026-10", 2, True]],
                            payments=[["001", "2026-10", "paid", 30]] * 3, payouts=[["2026-10", "paid", 90]],
                            paylines=[[30], [30]], accounting=[{"month": "2026-09"}, {"month": "2026-10"}])
                self.path = self.root / f"billing-{mode}-{side}" / "snapshot.json"
                self.path.parent.mkdir()
                self.path.write_text(json.dumps(data))
        self.path = self.root / "billing-reviewed-candidate/snapshot.json"
        self.data = json.loads(self.path.read_text())

    def check(self):
        self.path.write_text(json.dumps(self.data))
        with redirect_stdout(StringIO()):
            return report.compare(self.root, "live", "candidate")

    def test_same(self):
        self.data["generated"]["invoices"].reverse()
        self.assertEqual(self.check(), [])

    def test_offset_and_duplicate(self):
        bills = self.data["generated"]["invoices"]
        bills[0]["net_amount"] += 10
        bills[1]["net_amount"] -= 10
        self.data["paylines"].pop()
        changes = self.check()
        self.assertEqual(len(changes), 5)
        self.assertIn(["reviewed", "paylines", "before", [30]], changes)

    def test_credit_owner_and_school(self):
        note = self.data["correctedLedger"]["credits"][0]
        note["owner"] = "002"
        with self.assertRaisesRegex(ValueError, "Credit ownership"):
            self.check()
        note.update(owner="001", ownership_valid=False)
        with self.assertRaisesRegex(ValueError, "Credit ownership"):
            self.check()

    def test_returned_bills(self):
        self.data["created"][0]["net"] += 1
        self.assertEqual([x[1] for x in self.check()], ["created", "created"])
        self.data["created"].pop()
        with self.assertRaisesRegex(ValueError, "returned invoices"):
            self.check()

    def test_exit_codes(self):
        def verdict():
            return subprocess.run([sys.executable, report.__file__, self.root, "live", "candidate"],
                                  capture_output=True).returncode
        self.assertEqual(verdict(), 0)
        self.data["generated"]["invoices"][0]["net_amount"] += 1
        self.check()
        self.assertEqual(verdict(), 1)
        self.path.unlink()
        self.assertEqual(verdict(), 2)

    def test_missing_artifact(self):
        (self.root / "billing-legacy-live/snapshot.json").unlink()
        with self.assertRaises(FileNotFoundError):
            self.check()

    def test_incomplete(self):
        for key, value in [("revision", "other"), ("date", "2026-12-30"), ("mode", "legacy"),
                           ("periods", []), ("confirmed", 0), ("paylines", []), ("accounting", []),
                           ("marks", self.data["marks"][:-1])]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                original = self.data[key]
                self.data[key] = value
                try:
                    self.check()
                finally:
                    self.data[key] = original
