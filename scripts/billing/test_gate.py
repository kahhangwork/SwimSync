import os
import subprocess
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import gate


class Gate(unittest.TestCase):
    def setUp(self):
        self.refs = dict(head="a", live="b", main="c")
        self.receipt = dict(**self.refs, run="123", differences=0, digest="d" * 64,
                            started=datetime.now(timezone.utc).isoformat(), attempt=1)

    def test_approval_and_expiry(self):
        gate.validate(self.receipt, self.refs)
        changed = dict(self.receipt, differences=1)
        gate.validate(dict(changed, approved=changed["digest"]), self.refs)
        for invalid in [changed, dict(changed, approved="x"), dict(self.receipt, started="2001-01-01T00:00:00Z"),
                        dict(self.receipt, live="moved"), dict(self.receipt, main="moved"), dict(self.receipt, head="other")]:
            with self.assertRaises(ValueError):
                gate.validate(invalid, self.refs)

    def test_scope(self):
        with patch.object(subprocess, "check_output", return_value="docs/TESTING.md\0"):
            self.assertFalse(gate.billing_paths("before", "after"))
        with patch.object(subprocess, "check_output", return_value="supabase/tests/booking_retire_race.test.sql\0"):
            self.assertFalse(gate.billing_paths("before", "after"))
        for path in ["supabase/migrations/bill.sql", "supabase/functions/generate-invoices/core.ts",
                     "SwimSyncApp/features/family/guest.ts", "SwimSyncAdmin/lib/students.rpc.ts",
                     "SwimSyncApp/lib/scheduleWeek.ts", "SwimSyncApp/features/add-child/dao/addChild.rpc.ts",
                     "SwimSyncAdmin/app/api/disable-coach/route.ts", "SwimSyncAdmin/app/api/reactivate-coach/route.ts"]:
            with patch.object(subprocess, "check_output", return_value=path + "\0docs/guide.md\0"):
                self.assertEqual(gate.billing_paths("before", "after"), [path])

    @patch.dict(os.environ, SWIMSYNC_UNATTENDED="0")
    def test_existing_proof_must_match_remote(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(gate, "git", side_effect=lambda *args: tmp if args[0] == "rev-parse" else ""), \
             patch.object(gate, "billing_paths", side_effect=lambda base, head: ["bill.sql"] if base == "b" else []), \
             patch.object(gate, "revisions", return_value=self.refs), \
             patch.object(gate, "collect", return_value=self.receipt) as collect, \
             patch("sys.argv", ["gate", "--gate", "a"]):
            self.addCleanup(os.chdir, os.getcwd())
            with self.assertRaisesRegex(ValueError, "Missing billing comparison"):
                gate.main()
            path = Path(tmp) / "swimsync-billing-comparison.json"
            path.write_text(gate.canonical(self.receipt))
            self.assertEqual(gate.main(), 0)
            collect.return_value = dict(self.receipt, attempt=2)
            with self.assertRaisesRegex(ValueError, "changed"):
                gate.main()

    @patch.dict(os.environ, SWIMSYNC_UNATTENDED="0")
    def test_recheck_refuses_a_moved_release_or_expired_evidence(self):
        def recheck(main="c", tag="t", live="b"):
            with patch("sys.argv", ["gate", "--recheck", "a", main, tag, live]):
                return gate.main()
        with tempfile.TemporaryDirectory() as tmp, patch.object(gate, "git", side_effect=lambda *args: tmp if args[0] == "rev-parse" else ""), \
             patch.object(gate, "billing_paths", return_value=["bill.sql"]) as paths, \
             patch.object(gate, "remote_state", return_value=["c", "t", "b"]), \
             patch.object(gate, "revisions", return_value=self.refs), \
             patch.object(gate, "collect") as collect:
            self.addCleanup(os.chdir, os.getcwd())
            path = Path(tmp) / "swimsync-billing-comparison.json"
            with self.assertRaisesRegex(ValueError, "Missing billing comparison"):
                recheck()
            path.write_text(gate.canonical(self.receipt))
            self.assertEqual(recheck(), 0)
            for moved in [dict(main="x"), dict(tag="x"), dict(live="x")]:
                with self.assertRaisesRegex(ValueError, "after marking"):
                    recheck(**moved)
            path.write_text(gate.canonical(dict(self.receipt, started="2001-01-01T00:00:00Z")))
            with self.assertRaisesRegex(ValueError, "fresh comparison"):
                recheck()
            paths.return_value = []
            self.assertEqual(recheck(), 0)
            with self.assertRaisesRegex(ValueError, "after marking"):
                recheck(live="x")
            collect.assert_not_called()

    def test_a_silent_remote_times_out(self):
        with patch.object(gate, "REMOTE_TIMEOUT", 0.2), \
             patch.object(gate, "git", side_effect=lambda *args, **kw: gate.run("sleep", "5", **kw)):
            with self.assertRaises(subprocess.TimeoutExpired):
                gate.remote_state()

    def test_no_unattended_comparison(self):
        with patch.dict(os.environ, SWIMSYNC_UNATTENDED="1"), self.assertRaisesRegex(ValueError, "attended"):
            gate.main()

    def test_failed_run_cannot_be_approved(self):
        job = dict(head_sha="a", conclusion="failure", path=".github/workflows/compare-billing.yml", event="push")
        with patch.object(gate, "run", side_effect=["", gate.canonical(job), "", '{"jobs":[]}']), \
             patch.object(subprocess, "run"), patch.object(gate, "compare", return_value=[["different"]]):
            with self.assertRaisesRegex(ValueError, "reviewable"):
                gate.collect("123", self.refs)
