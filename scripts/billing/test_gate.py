import os
import subprocess
import tempfile
import unittest
from contextlib import contextmanager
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
                     "SwimChapterApp/features/family/guest.ts", "SwimChapterAdmin/lib/students.rpc.ts",
                     "SwimChapterApp/lib/scheduleWeek.ts", "SwimChapterApp/features/add-child/dao/addChild.rpc.ts",
                     "SwimChapterAdmin/app/api/disable-coach/route.ts", "SwimChapterAdmin/app/api/reactivate-coach/route.ts",
                     "SwimChapterApp/features/family/guest.ts".replace("Chapter", "Sync"),
                     "SwimChapterAdmin/lib/students.rpc.ts".replace("Chapter", "Sync")]:
            with patch.object(subprocess, "check_output", return_value=path + "\0docs/guide.md\0"):
                self.assertEqual(gate.billing_paths("before", "after"), [path])

    @patch.dict(os.environ, SWIMSYNC_UNATTENDED="0")
    def test_existing_proof_must_match_remote(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(gate, "git", side_effect=lambda *args: tmp if args[0] == "rev-parse" else ""), \
             patch.object(gate, "billing_paths", side_effect=lambda base, head: ["bill.sql"] if base == "b" else []), \
             patch.object(gate, "remote_state", return_value=["c", "t", "b"]), \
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

    @contextmanager
    def checkout(self, *paths):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, SWIMSYNC_UNATTENDED="0"), \
             patch.object(gate, "git", side_effect=lambda *args: tmp if args[0] == "rev-parse" else "") as git, \
             patch.object(gate, "billing_paths", return_value=list(paths)), \
             patch.object(gate, "remote_state", return_value=["c", "t", "b"]), \
             patch.object(gate, "revisions", return_value=self.refs), \
             patch.object(gate, "collect", side_effect=lambda run, refs: dict(self.receipt)) as collect:
            self.addCleanup(os.chdir, os.getcwd())
            self.record = Path(tmp) / "swimsync-billing-comparison.json"
            self.marker = Path(tmp) / "mark"
            yield git, collect

    def call(self, *args):
        with patch("sys.argv", ["gate", *args]):
            return gate.main()

    def mark(self, *args):
        self.assertEqual(self.call("--gate", "a", "--mark", str(self.marker), *args), 0)
        sha, _, *state = self.marker.read_text().split()
        self.assertEqual([sha, *state[:3]], ["a", "c", "t", "b"])
        return state

    def test_recheck_refuses_a_moved_release_or_expired_evidence(self):
        with self.checkout("bill.sql") as (_, collect):
            with self.assertRaisesRegex(ValueError, "Missing billing comparison"):
                self.mark()
            self.assertFalse(self.marker.exists())
            self.record.write_text(gate.canonical(self.receipt))
            state = self.mark()
            collect.reset_mock()
            self.assertEqual(self.call("--recheck", "a", *state), 0)
            for i in range(3):
                with self.assertRaisesRegex(ValueError, "after marking"):
                    self.call("--recheck", "a", *state[:i], "x", *state[i + 1:])
            with patch.object(gate.time, "time", return_value=gate.time.time() + 86400), \
                 self.assertRaisesRegex(ValueError, "fresh comparison"):
                self.call("--recheck", "a", *state)
            collect.assert_not_called()

    def test_recheck_refuses_a_replaced_comparison(self):
        with self.checkout("bill.sql"):
            self.record.write_text(gate.canonical(self.receipt))
            state = self.mark()
            for other in [dict(self.receipt, run="124"), dict(self.receipt, started=datetime.now(timezone.utc).isoformat())]:
                self.record.write_text(gate.canonical(other))
                with self.assertRaisesRegex(ValueError, "Comparison changed"):
                    self.call("--recheck", "a", *state)
            self.record.unlink()
            with self.assertRaisesRegex(ValueError, "Missing billing comparison"):
                self.call("--recheck", "a", *state)

    def test_evidence_that_expires_while_marking_is_refused(self):
        with self.checkout("bill.sql") as (_, collect):
            self.record.write_text(gate.canonical(self.receipt))
            later = gate.time.time() + 86400
            def slow(run, refs):
                clock.return_value = later
                return dict(self.receipt)
            collect.side_effect = slow
            with patch.object(gate.time, "time", return_value=gate.time.time()) as clock, \
                 self.assertRaisesRegex(ValueError, "fresh comparison"):
                self.mark()
            self.assertFalse(self.marker.exists())

    def test_a_new_comparison_voids_the_mark(self):
        with self.checkout() as (_, collect):
            self.marker = self.record.with_name("swimsync-deploy-ok")
            self.mark()
            collect.side_effect = ValueError("no run")
            with self.assertRaisesRegex(ValueError, "no run"):
                self.call("--run", "123")
            self.assertFalse(self.marker.exists())
            with self.assertRaisesRegex(ValueError, "Finish the billing comparison"):
                self.mark()

    def test_billing_classed_by_hand_needs_evidence(self):
        with self.checkout() as (git, _):
            state = self.mark()
            self.assertEqual(state[3], "none")
            self.assertEqual(self.call("--recheck", "a", *state), 0)
            with patch.object(gate, "billing_paths", return_value=["bill.sql"]), self.assertRaisesRegex(ValueError, "Mark the release again"):
                self.call("--recheck", "a", *state)
            with self.assertRaisesRegex(ValueError, "Missing billing comparison"):
                self.mark("--billing")
            self.record.write_text(gate.canonical(dict(self.receipt, differences=1)))
            with self.assertRaisesRegex(ValueError, "Comparison changed"):
                self.call("--recheck", "a", *state)
            self.record.write_text(gate.canonical(self.receipt))
            for alone in [["--billing"], ["--mark", str(self.marker)]]:
                with self.assertRaises(SystemExit):
                    self.call(*alone)
                self.assertTrue(self.record.exists())
            self.assertNotEqual(self.mark("--billing")[3], "none")
            self.assertNotEqual(self.mark()[3], "none")
            self.record.write_text(gate.canonical(dict(self.receipt, started="2001-01-01T00:00:00Z")))
            with self.assertRaisesRegex(ValueError, "fresh comparison"):
                self.mark()
            self.record.write_text(gate.canonical(dict(self.receipt, live="older release")))
            self.assertEqual(self.mark()[3], "none")
            self.record.write_text(gate.canonical(dict(self.receipt, head="other branch")))
            answer, code = git.side_effect, 1
            def unrelated(*args):
                if args[0] == "merge-base":
                    raise subprocess.CalledProcessError(code, args)
                return answer(*args)
            git.side_effect = unrelated
            self.assertEqual(self.mark()[3], "none")
            code = 128
            with self.assertRaisesRegex(ValueError, "relate the comparison"):
                self.mark()
            git.side_effect = answer
            self.record.write_text(gate.canonical(dict(self.receipt, head="b", started="2001-01-01T00:00:00Z")))
            self.assertEqual(self.mark()[3], "none")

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
