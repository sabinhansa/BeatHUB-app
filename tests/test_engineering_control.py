from dataclasses import replace
from concurrent.futures import ThreadPoolExecutor
import io
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
import unittest
from unittest.mock import PropertyMock, patch

from rich.console import Console

from tools.engineering_control.__main__ import record_claude_status_line, wrap_status_line
from tools.engineering_control.adapters import Inventory, claude_windows, codex_windows, mailbox_is_quiet, normalized_path, orca_read
from tools.engineering_control.config import load_config
from tools.engineering_control.consumption import observation_delta
from tools.engineering_control.dashboard import monitor_lock, render
from tools.engineering_control.execution import Lease, _SUPERVISED, adopt_receipt, mark_submitting, release_unsubmitted, reserve
from tools.engineering_control.report import local_interpretation, refresh_plan
from tools.engineering_control.scheduler import evaluate, forecast
from tools.engineering_control.simulation import simulate_dispatch, synthetic_receipt
from tools.engineering_control.store import Store
from tools.engineering_control.supervised import launch_once, parse_start_reply, submit_leased, verified_launch_commit


ROOT = Path(__file__).resolve().parents[1]


class ControllerTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name)
        self.store = Store(self.path)
        self.config = load_config(ROOT / "engineering-control.toml")
        self.now = time.time()
        self.inventory = Inventory(True, {}, {})

    def source(self, provider, short=20, weekly=30, age=0, reset=600, names=("5h", "week")):
        all_windows = [("5h", self.now - age, short, 300, self.now + reset),
                       ("week", self.now - age, weekly, 10080, self.now + reset + 10000)]
        self.store.record_source(provider, [w for w in all_windows if w[0] in names], "test")

    def task(self, issue=1, role="backend", approved=True, dependencies=()):
        ident = self.store.enqueue(issue, role, "Scoped brief", self.config.routes[(role, "standard")], issue,
                                   dependencies, self.config.base_ref)
        if approved:
            row = next(task for task in self.store.tasks() if task["id"] == ident)
            self.store.approve(ident, row["digest"])
        return ident

    def plans(self, mode="synchronized", paused=False):
        return evaluate(self.config, self.store.tasks(), self.store.quotas(), self.inventory, mode, paused,
                        self.now, self.path, self.store.calibration())

    def both(self):
        self.source("codex")
        self.source("claude")

    def interrupted(self, task, confirmed=False, note=None, approve=False):
        path = normalized_path(str(self.path / "worktree"))
        commit = "a" * 40
        fingerprint = self.store.checkpoint(task, "interrupted", "s1", "d1", "r1", path, "feature/task", commit, confirmed, note)
        if approve:
            self.store.approve(task, fingerprint)
        return path, {path: {"branch": "refs/heads/feature/task", "HEAD": commit}}

    def test_each_window_blocks_independently(self):
        self.both()
        task = self.task()
        for short, weekly in ((100, 25), (25, 100), (80, 25), (25, 80)):
            with self.subTest(short=short, weekly=weekly):
                self.source("codex", short=short, weekly=weekly)
                self.assertEqual(self.plans()[task].action, "hold")

    def test_split_windows_and_recovery_need_new_observations(self):
        self.both()
        task = self.task()
        self.source("claude", reset=-1)
        self.assertIn("stale", self.plans()[task].detail)
        self.assertEqual(self.plans("independent")[task].action, "would launch")
        self.source("claude", reset=100, weekly=100)
        self.assertEqual(self.plans()[task].action, "hold")
        self.source("claude", reset=100, weekly=81)
        self.assertEqual(self.plans()[task].action, "hold")
        self.source("claude", reset=100)
        self.assertEqual(self.plans()[task].action, "would launch")

    def test_missing_stale_and_incomplete_windows_fail_closed(self):
        self.source("codex")
        task = self.task()
        self.assertIn("unavailable", self.plans()[task].detail)
        self.source("claude", age=400)
        self.assertIn("stale", self.plans()[task].detail)
        self.source("claude", names=("5h",))
        self.assertIn("unavailable", self.plans()[task].detail)
        self.source("claude", names=())
        self.assertEqual(self.plans()[task].action, "hold")

    def test_approvals_dependencies_pause_and_route_revalidation(self):
        self.both()
        prerequisite = self.task(1)
        task = self.task(2, "frontend", approved=False, dependencies=(prerequisite,))
        self.assertIn("approval", self.plans()[task].detail)
        with self.assertRaises(ValueError):
            self.store.approve(task, "wrong")
        row = next(row for row in self.store.tasks() if row["id"] == task)
        self.store.approve(task, row["digest"])
        self.assertIn("dependencies", self.plans()[task].detail)
        self.store.checkpoint(prerequisite, "done", None, None, None, None, None, None, False)
        self.assertEqual(self.plans()[task].action, "would launch")
        self.assertEqual(self.plans(paused=True)[task].detail, "scheduler paused")
        self.config = replace(self.config, base_ref="another-base")
        self.assertIn("approval", self.plans()[task].detail)

    def test_duplicate_queue_and_ambiguous_receipt_are_held(self):
        self.both()
        task = self.task()
        self.assertEqual(self.task(), task)
        self.assertEqual(len(self.store.tasks()), 1)
        with self.assertRaises(ValueError):
            self.store.enqueue(1, "backend", "Changed brief", self.config.routes[("backend", "standard")],
                               1, (), self.config.base_ref)
        self.store.checkpoint(task, "starting", None, None, None, None, None, None, False)
        self.assertIn("reconciliation", self.plans()[task].detail)
        self.store.checkpoint(task, "uncertain", None, None, None, None, None, None, False)
        self.assertEqual(self.plans()[task].action, "hold")

    def test_existing_worker_and_confirmed_exit_recovery(self):
        self.both()
        task = self.task()
        path, trees = self.interrupted(task)
        self.inventory = Inventory(True, trees, {})
        self.assertIn("exact Orca proof", self.plans()[task].detail)
        self.inventory = Inventory(True, trees, {"s1": {"path": path, "state": "working", "agentType": "codex"}})
        self.assertIn("same-session resume is disabled", self.plans()[task].detail)
        self.inventory.agents["s1"]["state"] = "idle"
        self.assertEqual(self.plans()[task].action, "hold")
        self.interrupted(task, confirmed=True, note="Only finish the final assertion", approve=True)
        self.inventory = Inventory(True, trees, {}, frozenset({"d1"}), frozenset({path}))
        self.assertEqual(self.plans()[task].action, "would restore")
        self.source("claude", names=())
        self.assertEqual(self.plans("independent")[task].action, "hold")
        self.source("claude")
        self.assertEqual(self.plans()[task].action, "would restore")
        self.inventory.worktrees[path]["HEAD"] = "b" * 40
        self.assertIn("differs", self.plans()[task].detail)

    def test_replacement_requires_checkpoint_approval_and_new_session(self):
        self.store = Store(self.path / "simulation")
        self.both()
        task = self.task()
        path, trees = self.interrupted(task, confirmed=True, note="Run only the remaining check")
        self.inventory = Inventory(True, trees, {}, frozenset({"d1"}), frozenset({path}))
        self.assertIn("checkpoint requires human approval", self.plans()[task].detail)
        self.interrupted(task, confirmed=True, note="Run only the remaining check", approve=True)
        self.source("codex", weekly=100)
        with self.assertRaisesRegex(ValueError, "allowance"):
            simulate_dispatch(self.store, self.config, task, inventory=self.inventory)
        self.source("codex")
        self.source("claude", age=500)
        with self.assertRaisesRegex(ValueError, "stale"):
            simulate_dispatch(self.store, self.config, task, inventory=self.inventory)
        self.source("claude")
        def check_source(row, args):
            brief = Path(args[args.index("--spec-file") + 1]).read_text()
            self.assertIn("Run only the remaining check", brief)
            self.assertIn("Do not ask Orca to wake", brief)
            self.assertIn("a" * 40, args)
            return synthetic_receipt(row, args)
        receipt = simulate_dispatch(self.store, self.config, task, check_source, self.inventory)
        self.assertNotEqual(receipt.session, "s1")
        self.assertEqual(receipt.commit, "a" * 40)
        self.assertNotEqual(normalized_path(receipt.path), path)
        self.assertEqual(self.store.tasks()[0]["session"], receipt.session)

    def test_automation_or_pending_worktree_fences_original_and_replacement(self):
        self.both()
        task = self.task()
        self.inventory = Inventory(True, {}, {}, scheduling_clear=False)
        self.assertIn("automation", self.plans()[task].detail)
        old = normalized_path(str(self.path / "control-1-backend-01a"))
        self.inventory = Inventory(True, {old: {"branch": "refs/heads/control-1-backend-01a"}}, {})
        self.assertIn("matching worker", self.plans()[task].detail)
        path, trees = self.interrupted(task, confirmed=True, note="Final assertion", approve=True)
        self.inventory = Inventory(True, trees, {}, frozenset({"d1"}), frozenset())
        self.assertIn("clean and committed", self.plans()[task].detail)

    def test_pending_native_messages_or_truncated_inbox_withhold_exit_proof(self):
        self.assertTrue(mailbox_is_quiet({"messages": [{"type": "worker_done", "handled": True}]}))
        for pending in ("question", "reply", "dispatch", "status"):
            self.assertFalse(mailbox_is_quiet({"messages": [{"type": pending, "handled": False}]}))
        self.assertFalse(mailbox_is_quiet({"messages": [{"handled": True}] * 100}))
        self.assertFalse(mailbox_is_quiet({"messages": [{}]}))

    def test_queue_uses_each_route_and_limits_concurrency(self):
        self.both()
        for issue, role in enumerate(("backend", "frontend", "qa"), 1):
            task = self.task(issue, role)
            plan = self.plans()[task]
            route = self.config.routes[(role, "standard")]
            self.assertIn(route.model, plan.arguments)
            self.assertIn(route.effort, plan.arguments)
            self.assertIn("new-child", plan.arguments)
        self.assertEqual(sum(plan.action == "would launch" for plan in self.plans().values()), 2)

    def test_simulated_dispatch_is_gated_and_reserved_once(self):
        self.store = Store(self.path / "simulation")
        task = self.task()
        with self.assertRaisesRegex(ValueError, "unavailable"):
            simulate_dispatch(self.store, self.config, task)
        self.both()
        receipt = simulate_dispatch(self.store, self.config, task)
        self.assertTrue(receipt.session.startswith("sim-session"))
        with self.assertRaisesRegex(ValueError, "existing worker"):
            simulate_dispatch(self.store, self.config, task)
        self.assertEqual(Store(self.store.directory).tasks()[0]["dispatch"], receipt.dispatch)

    def test_simulated_lost_receipt_fences_retry(self):
        self.store = Store(self.path / "simulation")
        task = self.task()
        self.both()
        def lose_receipt(_task, _args):
            raise OSError("response lost")

        with self.assertRaisesRegex(ValueError, "outcome uncertain"):
            simulate_dispatch(self.store, self.config, task, lose_receipt)
        self.assertEqual(self.store.tasks()[0]["state"], "uncertain")
        with self.assertRaisesRegex(ValueError, "reconciliation"):
            simulate_dispatch(self.store, self.config, task)

    def test_lease_is_single_use_and_rechecks_quota_and_approval_at_submit(self):
        self.store = Store(self.path / "simulation")
        self.both()
        task = self.task()
        def try_reserve(_):
            try:
                return reserve(self.store, self.config, task, self.inventory)
            except ValueError:
                return None
        with ThreadPoolExecutor(max_workers=2) as pool:
            leases = [lease for lease in pool.map(try_reserve, range(2)) if lease]
        self.assertEqual(len(leases), 1)
        lease = leases[0]
        self.source("claude", names=())
        with self.assertRaisesRegex(ValueError, "unavailable"):
            mark_submitting(self.store, self.config, lease, self.inventory)
        self.source("claude")
        self.store.revoke(task)
        with self.assertRaisesRegex(ValueError, "approval"):
            mark_submitting(self.store, self.config, lease, self.inventory)
        self.store.approve(task, lease.task["digest"])
        mark_submitting(self.store, self.config, lease, self.inventory)
        with self.assertRaisesRegex(ValueError, "already used"):
            mark_submitting(self.store, self.config, lease, self.inventory)

    def test_supervised_transport_rejects_missing_or_tampered_lease_before_spawn(self):
        self.both()
        ident = self.task()
        task = self.store.tasks()[0]
        with patch("tools.engineering_control.supervised.inspect_worktrees", return_value=self.inventory):
            with patch("tools.engineering_control.supervised.subprocess.run") as spawn:
                invalid = Lease("unknown", "invalid", task, (), "")
                with self.assertRaisesRegex(ValueError, "already used"):
                    submit_leased(self.store, self.config, invalid, "run_a", "orca")
                valid = reserve(self.store, self.config, ident, self.inventory, authority=_SUPERVISED,
                                confirmation=("start", task["digest"]), launch_commit="a" * 40)
                changed = replace(valid, arguments=("orchestration", "reply"))
                with self.assertRaisesRegex(ValueError, "arguments do not match"):
                    submit_leased(self.store, self.config, changed, "run_a", "orca")
                spawn.assert_not_called()

    def test_supervised_receipt_requires_exact_git_base_and_effective_route(self):
        self.both()
        ident = self.task()
        task = self.store.tasks()[0]
        lease = reserve(self.store, self.config, ident, self.inventory, authority=_SUPERVISED,
                        confirmation=("start", task["digest"]), launch_commit="a" * 40)
        self.assertIn("a" * 40, lease.arguments)
        self.assertNotIn(self.config.base_ref, lease.arguments)
        packet = {"ok": True, "result": {"state": "ready", "turnStart": "observed", "runId": "run_a",
                  "dispatchId": "ctx_a", "launch": {"effective": {"agent": "codex", "model": task["model"],
                  "effort": task["effort"]}}, "effects": [{"kind": "worktree", "action": "created_child",
                  "id": "repo::local/" + lease.marker}, {"kind": "terminal", "role": "agent", "sessionId": "session"}]}}
        branch = "branch/" + lease.marker
        with patch("tools.engineering_control.supervised.git_read", side_effect=[branch, "a" * 40]):
            self.assertEqual(parse_start_reply(packet, lease, "run_a", "a" * 40).dispatch, "ctx_a")
        with patch("tools.engineering_control.supervised.git_read", side_effect=[branch, "b" * 40]):
            with self.assertRaisesRegex(ValueError, "Git base"):
                parse_start_reply(packet, lease, "run_a", "a" * 40)
        packet["result"]["launch"]["effective"]["effort"] = "high"
        with self.assertRaisesRegex(ValueError, "effective settings"):
            parse_start_reply(packet, lease, "run_a", "a" * 40)

    def test_supervised_wrong_checkout_or_missing_base_leaves_queue_unreserved(self):
        self.both()
        ident = self.task()
        task = self.store.tasks()[0]
        remotes = (["https://github.com/someone/Other.git"],
                   [f"git@github.com:{self.config.repo}.git", subprocess.CalledProcessError(128, "git")])
        for outcome in remotes:
            with self.subTest(outcome=outcome), patch.object(type(self.config), "state_directory", new_callable=PropertyMock,
                                                           return_value=self.store.directory):
                with patch("tools.engineering_control.supervised.orca_executable", return_value="orca"), \
                     patch("tools.engineering_control.supervised.no_paid_credentials", return_value=True), \
                     patch("tools.engineering_control.supervised.git_read", side_effect=outcome), \
                     patch("tools.engineering_control.supervised.reserve") as pin:
                    with self.assertRaises((ValueError, subprocess.CalledProcessError)):
                        launch_once(self.store, self.config, ident, "start", task["digest"], "run_a")
                    pin.assert_not_called()
            self.assertEqual(self.store.tasks()[0]["state"], "queued")

    def test_current_checkout_https_origin_resolves_to_commit(self):
        with patch("tools.engineering_control.supervised.git_read", side_effect=[f"https://github.com/{self.config.repo}.git", "a" * 40]) as git:
            self.assertEqual(verified_launch_commit(self.config, {}, "start"), "a" * 40)
            self.assertEqual(git.call_args.args, ("rev-parse", "--verify", self.config.base_ref + "^{commit}"))

    def test_interrupted_submission_stays_fenced_until_exact_receipt_adoption(self):
        self.store = Store(self.path / "simulation")
        self.both()
        task = self.task()
        child_script = ("import sys,time; from tools.engineering_control.adapters import Inventory; "
                        "from tools.engineering_control.config import load_config; "
                        "from tools.engineering_control.store import Store; "
                        "from tools.engineering_control.execution import reserve,mark_submitting; "
                        "s=Store(sys.argv[1]); c=load_config('engineering-control.toml'); i=Inventory(True,{},{}); "
                        "r=reserve(s,c,sys.argv[2],i); mark_submitting(s,c,r,i); "
                        "print(r.id,r.marker,flush=True); time.sleep(15)")
        with subprocess.Popen([sys.executable, "-c", child_script, str(self.store.directory), task], cwd=ROOT,
                              stdout=subprocess.PIPE, text=True) as child:
            try:
                lease_id, marker = child.stdout.readline().strip().split()
            finally:
                child.kill()
        reopened = Store(self.store.directory)
        with self.assertRaisesRegex(ValueError, "reconciliation"):
            reserve(reopened, self.config, task, self.inventory)
        with self.assertRaisesRegex(ValueError, "positive reconciliation"):
            release_unsubmitted(reopened, lease_id, self.inventory, now=self.now + 120)
        row = reopened.tasks()[0]
        receipt = synthetic_receipt(row, ("--name", marker, "--base-branch", self.config.base_ref))
        with self.assertRaisesRegex(ValueError, "cannot prove"):
            adopt_receipt(reopened, lease_id, receipt, self.inventory)
        path = normalized_path(receipt.path)
        proof = Inventory(True, {path: {"HEAD": receipt.commit, "branch": f"refs/heads/{receipt.branch}"}},
                          {receipt.session: {"path": path, "dispatch": receipt.dispatch}})
        adopt_receipt(reopened, lease_id, receipt, proof)
        adopt_receipt(reopened, lease_id, receipt, proof)
        self.assertEqual(reopened.tasks()[0]["dispatch"], receipt.dispatch)

    def test_expired_unsubmitted_lease_needs_marker_reconciliation(self):
        self.store = Store(self.path / "simulation")
        self.both()
        task = self.task()
        lease = reserve(self.store, self.config, task, self.inventory, now=self.now)
        with self.assertRaisesRegex(ValueError, "expired"):
            mark_submitting(self.store, self.config, lease, self.inventory, now=self.now + 46)
        marker = Inventory(True, {str(self.path / lease.marker): {}}, {})
        with self.assertRaisesRegex(ValueError, "Matching worktree"):
            release_unsubmitted(self.store, lease.id, marker, now=self.now + 46)
        release_unsubmitted(self.store, lease.id, self.inventory, now=self.now + 46)
        next_lease = reserve(self.store, self.config, task, self.inventory, now=self.now + 46)
        self.assertNotEqual(next_lease.id, lease.id)

    def test_margin_reserve_and_per_window_account_calibration(self):
        self.both()
        task = self.task()
        self.source("codex", short=77.5)
        self.assertIn("allowance", self.plans()[task].detail)
        self.source("codex", short=77)
        self.assertEqual(self.plans()[task].action, "would launch")
        row = self.store.tasks()[0]
        first = {"used": 20, "minutes": 300, "observed": self.now - 100, "resets": self.now + 1000}
        last = first | {"observed": self.now - 10}
        self.assertEqual(observation_delta(first, last), ("below_resolution", None))
        self.store.record_consumption("empty", row, {"5h": first}, {"5h": last}, True)
        for n, delta in enumerate((8, 11, 9), 1):
            self.store.record_consumption(str(n), row, {"5h": first | {"observed": first["observed"] - n}},
                                          {"5h": last | {"used": 20 + delta}}, True)
        values = self.store.calibration()
        self.assertEqual(tuple(values.values()), (11,))
        self.source("codex", short=72, weekly=20)
        self.assertIn("allowance", self.plans()[task].detail)
        self.source("codex", short=20, weekly=72)
        self.assertEqual(self.plans()[task].action, "would launch")

    def test_process_kill_preserves_state_and_releases_monitor_lock(self):
        task = self.task()
        self.interrupted(task, confirmed=True)
        self.store.set("paused", True)
        script = ("import sys,time; from pathlib import Path; "
                  "from tools.engineering_control.dashboard import monitor_lock; "
                  "from tools.engineering_control.store import Store; "
                  "p=Path(sys.argv[1]); lock=monitor_lock(p/'monitor.lock'); lock.__enter__(); "
                  "Store(p).set('mode','independent'); print('ready', flush=True); time.sleep(15)")
        with subprocess.Popen([sys.executable, "-c", script, str(self.path)], cwd=ROOT,
                              stdout=subprocess.PIPE, text=True) as child:
            try:
                self.assertEqual(child.stdout.readline().strip(), "ready")
                with self.assertRaises(ValueError), monitor_lock(self.path / "monitor.lock"):
                    self.fail("A second monitor entered the lock")
            finally:
                child.kill()
        with monitor_lock(self.path / "monitor.lock"):
            restored = Store(self.path)
            row = restored.tasks()[0]
            self.assertEqual((row["id"], row["state"], row["session"], row["dispatch"], row["run"]),
                             (task, "interrupted", "s1", "d1", "r1"))
            self.assertEqual(row["approved"], row["digest"])
            self.assertTrue(restored.get("paused"))
            self.assertEqual(restored.get("mode"), "independent")

    def test_sanitized_daily_report_excludes_raw_quota(self):
        self.both()
        refresh_plan(self.store, self.config, [], {}, self.store.quotas(), self.now)
        public = (self.path / "resource-plan.md").read_text(encoding="utf-8")
        private = (self.path / "resource-plan-private.txt").read_text(encoding="utf-8")
        self.assertIn("Reserve 15%", public)
        self.assertNotIn("20% used", public)
        self.assertIn("20% used", private)
        self.source("codex", short=42)
        refresh_plan(self.store, self.config, [], {}, self.store.quotas(), self.now)
        self.assertIn("42% used", (self.path / "resource-plan-private.txt").read_text(encoding="utf-8"))

    def test_dashboard_renders_both_windows_and_dry_run_controls(self):
        self.both()
        snapshot = (self.store.quotas(), [], {}, {}, [], [])
        output = io.StringIO()
        Console(file=output, width=150).print(render(self.config, snapshot, "synchronized", False, self.now, True))
        for text in ("DRY RUN", "codex / 5h", "claude / weekly", "Recent events", "fresh"):
            self.assertIn(text, output.getvalue())

    def test_forecast_ignores_previous_epochs_and_insufficient_data(self):
        row = {"used": 25, "observed": self.now, "resets": self.now + 6000}
        older = row | {"used": 19, "observed": self.now - 120}
        middle = row | {"used": 22, "observed": self.now - 60}
        old_epoch = older | {"resets": self.now - 50}
        self.assertIsNone(forecast(row, [row, older, old_epoch], 100, self.now)[0])
        self.assertEqual(forecast(row, [row, middle, older], 100, self.now), (1500, 180, "trend only"))

    def test_provider_payloads_and_status_line_privacy(self):
        with self.assertRaises(ValueError):
            codex_windows({"rateLimits": {"primary": {"usedPercent": 0, "windowDurationMins": 300,
                                                     "resetsAt": self.now + 10}}}, self.now)
        sample = {"usedPercent": 4, "resetsAt": (self.now + 500) * 1000}
        windows = claude_windows({"status": "ok", "updatedAt": self.now * 1000,
                                  "session": sample | {"windowMinutes": 300},
                                  "weekly": sample | {"windowMinutes": 10080}})
        self.assertEqual({row[3] for row in windows}, {300, 10080})
        record_claude_status_line(self.store, json.dumps({"session_id": "s1", "unused_private_data": "ignore",
                                   "context_window": {"current_usage": {"input_tokens": 17,
                                                                       "cache_read_input_tokens": 8}}}))
        self.assertEqual(self.store.recent_metrics()[0]["cached_tokens"], 8)
        self.assertIsNone(self.store.get("unused_private_data"))
        with patch("tools.engineering_control.report.build_opener") as opener:
            opener.return_value.open.side_effect = OSError("offline")
            self.assertIsNone(local_interpretation("local summary"))

    def test_orca_account_list_uses_host_local_command_syntax(self):
        with patch("tools.engineering_control.adapters.orca_executable", return_value="orca"):
            with patch("tools.engineering_control.adapters.run_json", return_value={"ok": True, "result": {}}) as read:
                orca_read("account", "list")
                read.assert_called_once_with(["orca", "account", "list", "--json"])

    def test_status_line_forwards_raw_input_even_on_parse_error(self):
        original = self.path / "status-command.txt"
        original.write_text("existing-command", encoding="utf-8")
        with patch("sys.stdin", buffer_input := unittest.mock.Mock()), patch("subprocess.run") as call:
            buffer_input.buffer.read.return_value = b"invalid provider input"
            call.return_value.returncode = 3
            self.assertEqual(wrap_status_line(self.path, original), 3)
            call.assert_called_once_with("existing-command", shell=True, input=b"invalid provider input", check=False)


if __name__ == "__main__":
    unittest.main()
