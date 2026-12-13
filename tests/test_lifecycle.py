"""Telemetry, milestone fallback, handoff recovery, duplicate prevention and the supervised successor transport."""

from dataclasses import replace
import json
import os
from pathlib import Path
import subprocess
import time
import unittest
from unittest.mock import patch

from tools.engineering_control import roles, successor, telemetry
from tools.engineering_control.adapters import Inventory, normalized_path
from tools.engineering_control.config import load_config

from tests.test_failover_rotation import Base


def write_lines(path, records):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(json.dumps(record) for record in records) + "\n", encoding="utf-8")


class TelemetryTests(Base):
    def test_claude_transcript_reports_the_last_context_size(self):
        workspace = str(Path(self.temp.name) / "ws")
        folder = telemetry.claude_project_directory(workspace, Path(self.temp.name) / "claude")
        usage = lambda n: {"message": {"role": "assistant", "model": "claude-sonnet-5-5",
                                       "usage": {"input_tokens": 2, "cache_read_input_tokens": n, "cache_creation_input_tokens": 8}},
                           "timestamp": "2026-11-29T20:00:00Z"}
        write_lines(folder / "s1.jsonl", [usage(100), {"type": "user"}, usage(300000), {"message": {"role": "user"}}])
        reading = telemetry.read_context("claude", workspace, claude_root=Path(self.temp.name) / "claude")
        self.assertEqual((reading.tokens, reading.model, reading.session), (300010, "claude-sonnet-5-5", "s1"))
        self.assertIsNone(reading.window)

    def test_codex_rollout_is_matched_by_workspace_and_states_its_window(self):
        workspace = str(Path(self.temp.name) / "ws")
        home = Path(self.temp.name) / "codex"
        meta = {"type": "session_meta", "payload": {"cwd": workspace, "id": "t1"}}
        count = lambda n: {"timestamp": "2026-11-29T20:00:00Z", "payload": {"type": "token_count", "info": {
            "last_token_usage": {"input_tokens": n}, "model_context_window": 475000}}}
        write_lines(home / "2026" / "rollout-a.jsonl", [meta, count(1), count(424239)])
        write_lines(home / "2026" / "rollout-b.jsonl", [{"type": "session_meta", "payload": {"cwd": "elsewhere", "id": "t2"}}, count(9)])
        reading = telemetry.read_context("codex", workspace, codex_home=home)
        self.assertEqual((reading.tokens, reading.window, reading.session), (424239, 475000, "t1"))
        self.assertIsNone(telemetry.read_context("codex", str(Path(self.temp.name) / "other"), codex_home=home))

    def test_missing_or_malformed_records_yield_no_reading(self):
        self.assertIsNone(telemetry.read_context("claude", str(Path(self.temp.name) / "none"), claude_root=Path(self.temp.name)))
        workspace = str(Path(self.temp.name) / "ws")
        folder = telemetry.claude_project_directory(workspace, Path(self.temp.name))
        folder.mkdir(parents=True)
        (folder / "s.jsonl").write_text("not json\n{\"message\": {\"role\": \"assistant\", \"usage\": {\"input_tokens\": -5}}}\n")
        self.assertIsNone(telemetry.read_context("claude", workspace, claude_root=Path(self.temp.name)))

    def test_token_ceilings_trigger_before_a_huge_window_would(self):
        policy = self.config.management
        reading = lambda tokens: telemetry.Reading(tokens, 1_000_000, "m", time.time(), "transcript", "s")
        self.assertLess(telemetry.effective_percent(policy, reading(100_000)), policy.warn)
        self.assertGreaterEqual(telemetry.effective_percent(policy, reading(350_000)), policy.warn)
        self.assertGreaterEqual(telemetry.effective_percent(policy, reading(450_000)), policy.rotate)
        self.assertIsNone(telemetry.effective_percent(replace(policy, rotate_tokens=0, warn_tokens=0),
                                                      replace(reading(5), window=None)))

    def test_tick_feeds_native_readings_into_rotation(self):
        self.source("codex"), self.source("claude")
        roles.claim(self.store, self.config, "technical-lead", session="s-old", provider="codex", model="m", effort="high",
                    path=str(self.path / "tl"), branch="b", expect_epoch=0, now=self.now)
        reader = lambda provider, path: telemetry.Reading(460_000, 475_000, "", self.now, "rollout", "t")
        quiet = Inventory(True, {}, {}, names={})
        report = roles.management_tick(self.store, self.config, quiet, self.now, collect=lambda p: None, reader=reader,
                                        milestones=lambda p, since: 0)
        self.assertEqual(report["technical-lead"].action, "rotating")
        self.assertEqual(roles.snapshot(self.store)["technical-lead"]["reason"], "context")


class MilestoneTests(Base):
    def claimed(self):
        self.source("codex"), self.source("claude")
        roles.claim(self.store, self.config, "technical-lead", session="s-old", provider="claude", model="m", effort="high",
                    path=str(self.path / "tl"), branch="b", expect_epoch=0, now=self.now)
        return roles.snapshot(self.store)["technical-lead"]

    def test_without_telemetry_checkpoints_or_age_rotate_the_holder(self):
        row = self.claimed()
        evaluate = lambda milestones, now=self.now: roles.evaluate_rotation(self.config, row, None, self.store.quotas(), now, milestones)
        self.assertEqual(evaluate(0).action, "none")
        self.assertEqual(evaluate(2).action, "none")
        decision = evaluate(3)
        self.assertEqual((decision.action, decision.reason), ("rotate", "milestone"))
        late = self.now + self.config.management.max_session_seconds + 1
        self.source("codex"), self.source("claude")
        self.store.record_source("claude", [("5h", late, 20, 300, late + 600), ("week", late, 30, 10080, late + 99999)], "t")
        self.store.record_source("codex", [("5h", late, 20, 300, late + 600), ("week", late, 30, 10080, late + 99999)], "t")
        row = dict(row, expires=late + 100)
        self.assertEqual(roles.evaluate_rotation(self.config, row, None, self.store.quotas(), late, 0).reason, "milestone")

    def test_a_fresh_reading_overrides_the_milestone_fallback(self):
        row = self.claimed()
        reading = {"observed": self.now, "used": 10}
        self.assertEqual(roles.evaluate_rotation(self.config, row, reading, self.store.quotas(), self.now, 9).action, "none")

    def test_milestones_count_real_handoff_commits(self):
        repo = Path(self.temp.name) / "repo"
        (repo / "docs").mkdir(parents=True)
        run = lambda *a: subprocess.run(["git", "-C", str(repo), *a], check=True, capture_output=True, encoding="utf-8").stdout
        run("init", "-q"), run("config", "user.email", "t@example.invalid"), run("config", "user.name", "t")
        since = time.time() - 5
        for index in range(2):
            (repo / "docs" / "HANDOFF.md").write_text(str(index))
            run("add", "-A"), run("commit", "-q", "-m", f"handoff {index}")
        (repo / "other.txt").write_text("x")
        run("add", "-A"), run("commit", "-q", "-m", "unrelated")
        self.assertEqual(roles.count_milestones(str(repo), since), 2)


class RecoveryAndDuplicateTests(Base):
    def setUp(self):
        super().setUp()
        self.source("codex"), self.source("claude")
        roles.claim(self.store, self.config, "technical-lead", session="s-old", provider="codex", model="m", effort="high",
                    path=str(self.path / "tl"), branch="b", expect_epoch=0, now=self.now)
        roles.record_context(self.store, "s-old", 90, "reported", self.now)
        self.tl_path = normalized_path(str(self.path / "tl"))
        self.reader = lambda provider, path: None

    def inv(self, state="done", extra=None, names=None):
        agents = {"s-old": {"path": self.tl_path, "state": state, "agentType": "codex", "prompt": ""}} | (extra or {})
        return Inventory(True, {}, agents, names=names or {})

    def tick(self, when, collect, inventory=None):
        return roles.management_tick(self.store, self.config, inventory or self.inv(), when, collect, self.reader,
                                     lambda p, s: 0)["technical-lead"]

    def test_a_holder_that_never_writes_a_handoff_is_recovered_from_its_last_clean_commit(self):
        commit = "a" * 40
        stale = lambda path: roles.HandoffEvidence(commit, True, self.now - 1000)  # older than the rotation
        self.assertEqual(self.tick(self.now, stale).action, "rotating")
        self.assertEqual(self.tick(self.now + 10, stale).action, "rotating")  # inside the timeout
        decision = self.tick(self.now + self.config.management.handoff_timeout + 1, stale)
        self.assertEqual(decision.action, "handoff_ready")
        row = roles.snapshot(self.store)["technical-lead"]
        self.assertEqual((row["unclean"], row["handoff_commit"]), (1, commit))

    def test_uncommitted_work_blocks_recovery_and_a_working_holder_is_never_recovered(self):
        dirty = lambda path: roles.HandoffEvidence("a" * 40, False, self.now - 1000)
        late = self.now + self.config.management.handoff_timeout + 1
        self.tick(self.now, dirty)
        decision = self.tick(late, dirty)
        self.assertEqual(decision.action, "hold")
        self.assertIn("uncommitted", decision.detail)
        clean = lambda path: roles.HandoffEvidence("a" * 40, True, self.now - 1000)
        self.assertEqual(self.tick(late, clean, self.inv("working")).action, "rotating")

    def test_a_second_working_session_in_a_role_workspace_is_a_duplicate(self):
        other = normalized_path(str(self.path / "other"))
        names = {"technical lead": self.tl_path, "technical lead reserve": other}
        intruder = {"s-intruder": {"path": other, "state": "working", "agentType": "claude", "prompt": ""}}
        decision = self.tick(self.now, lambda p: None, self.inv("working", intruder, names))
        self.assertEqual(decision.action, "duplicate")
        self.assertIn("duplicate", [event["detail"] for event in self.store.events()][0])


class TransportTests(Base):
    def setUp(self):
        super().setUp()
        self.source("codex", short=95), self.source("claude")
        roles.claim(self.store, self.config, "technical-lead", session="s-old", provider="codex", model="m", effort="high",
                    path=str(self.path / "tl"), branch="b", expect_epoch=0, now=self.now)
        roles.begin_rotation(self.store, self.config, "technical-lead", 1, "quota",
                             roles.choose_successor(self.config, roles.snapshot(self.store)["technical-lead"], "quota",
                                                    self.store.quotas(), self.now), self.now)
        self.commit = "c" * 40
        roles.record_handoff(self.store, self.config, "technical-lead", 1, self.commit,
                             roles.HandoffEvidence(self.commit, True, self.now + 1))
        self.tl = normalized_path(str(self.path / "tl"))
        self.home = normalized_path(str(self.path / "reserve"))
        self.names = {"technical lead": self.tl, "technical lead reserve": self.home}
        self.trees = {self.tl: {"worktree": str(self.path / "tl")}, self.home: {"worktree": str(self.path / "reserve")}}
        self.inventory = Inventory(True, self.trees, {"s-old": {"path": self.tl, "state": "done", "agentType": "codex", "prompt": ""}},
                                   names=self.names)
        roles.confirm_exit(self.store, self.config, "technical-lead", 1, self.inventory, self.now)
        self.row = roles.snapshot(self.store)["technical-lead"]
        self.fingerprint = roles.successor_fingerprint(self.config, self.row)

    def clean(self, *args):
        return ""

    def test_reuse_prefers_the_providers_home_workspace_and_skips_dirty_or_busy_ones(self):
        route = json.loads(self.row["successor"])
        chosen = successor.reusable_workspace(self.store, self.config, "technical-lead", self.row, route, self.inventory, self.clean)
        self.assertEqual(normalized_path(chosen), self.home)
        dirty = lambda path, *a: "M file" if "reserve" in path and a[0] == "status" else ""
        chosen = successor.reusable_workspace(self.store, self.config, "technical-lead", self.row, route, self.inventory, dirty)
        self.assertEqual(normalized_path(chosen), self.tl)  # falls back to the quiet previous holder's workspace
        busy = Inventory(True, self.trees, {"s-x": {"path": self.home, "state": "working", "agentType": "claude", "prompt": ""}}
                         | self.inventory.agents, names=self.names)
        self.assertEqual(normalized_path(successor.reusable_workspace(self.store, self.config, "technical-lead", self.row,
                                                                      route, busy, self.clean)), self.tl)
        nothing = lambda path, *a: "M x" if a[0] == "status" else ""
        with self.assertRaisesRegex(ValueError, "No clean, quiet workspace"):
            successor.reusable_workspace(self.store, self.config, "technical-lead", self.row, route, self.inventory, nothing)

    def test_live_authority_is_required_and_needs_the_exact_fingerprint(self):
        live = replace_store(self)
        with self.assertRaisesRegex(ValueError, "supervised transport"):
            roles.reserve_successor(live, self.config, "technical-lead", self.inventory)
        roles.approve_successor(live, self.config, "technical-lead", self.fingerprint)
        for confirmation, workspace in (("0" * 64, "w"), (self.fingerprint, None)):
            with self.assertRaisesRegex(ValueError, "exact approval fingerprint"):
                roles.reserve_successor(live, self.config, "technical-lead", self.inventory, authority=roles.ROLE_LIVE,
                                        confirmation=confirmation, workspace=workspace)

    def test_a_launch_that_cannot_prove_its_settings_stays_fenced_until_reconciled(self):
        live = replace_store(self)
        roles.approve_successor(live, self.config, "technical-lead", self.fingerprint)
        route = json.loads(self.row["successor"])
        lease = roles.reserve_successor(live, self.config, "technical-lead", self.inventory, authority=roles.ROLE_LIVE,
                                        confirmation=self.fingerprint, workspace=str(self.path / "reserve"))
        roles.mark_successor_submitting(live, self.config, lease, self.inventory, authority=roles.ROLE_LIVE)
        roles.mark_successor_uncertain(live, lease.id, authority=roles.ROLE_LIVE)
        self.assertIsNone(successor.settings_stated({"ok": True, "result": {}}, route))
        self.assertFalse(successor.settings_stated({"launch": {"model": "other", "effort": route["effort"]}}, route))
        self.assertTrue(successor.settings_stated({"x": [{"model": route["model"], "effort": route["effort"]}]}, route))
        with self.assertRaisesRegex(ValueError, "accept-unverified-settings"):
            successor.reconcile_successor(live, self.config, "technical-lead")
        agents = {"s-new": {"path": self.home, "state": "working", "agentType": "claude", "prompt": lease.marker}}
        proof = Inventory(True, self.trees, agents, names=self.names)
        git = lambda path, *a: {"branch": lease.marker, "rev-parse": self.commit}.get(a[0] if a[0] != "branch" else "branch", "")
        with patch.object(successor, "git", git):
            result = successor.reconcile_successor(live, self.config, "technical-lead", accept_unverified_settings=True,
                                                   discoverer=lambda *a: ("s-new", proof))
        self.assertEqual(result["session"], "s-new")
        final = roles.snapshot(live)["technical-lead"]
        self.assertEqual((final["epoch"], final["state"], final["session"]), (2, "active", "s-new"))

    def test_discovery_needs_exactly_one_marked_session(self):
        route = json.loads(self.row["successor"])
        marked = lambda n: {f"s{i}": {"path": self.home, "state": "working", "agentType": "claude", "prompt": "marker-1"} for i in range(n)}
        reader = lambda n: (lambda tasks: Inventory(True, self.trees, marked(n), names=self.names))
        found, _ = successor.discover(self.store, route, str(self.path / "reserve"), "s-old", "marker-1", reader(1), lambda s: None, 2)
        self.assertEqual(found, "s0")
        for count in (0, 2):
            with self.assertRaisesRegex(ValueError, "exactly one"):
                successor.discover(self.store, route, str(self.path / "reserve"), "s-old", "marker-1", reader(count), lambda s: None, 2)

    def test_prompt_is_a_single_safe_line_naming_marker_and_commit(self):
        lease = roles.RoleLease("id", "role-technical-lead-e2-abc", "technical-lead", 1, {}, self.commit, "")
        text = successor.successor_prompt(lease, self.row)
        self.assertNotIn("\n", text)
        self.assertIn(lease.marker, text)
        self.assertIn(self.commit, text)
        self.assertEqual(text, text.replace("&", "").replace("|", "").replace("<", "").replace(">", ""))

    def live_store(self):
        from tools.engineering_control.store import Store
        live = Store(self.config.state_directory)
        with self.store.connect() as src, live.connect() as dst:
            src.backup(dst)
        roles.approve_successor(live, self.config, "technical-lead", self.fingerprint)
        return live

    def launch(self, reply, session_found=True, returncode=0):
        """Run the live transport with every external call replaced by a fake."""
        calls = []
        completed = lambda args, **kw: subprocess.CompletedProcess(args, returncode, json.dumps(reply), "")

        def fake_git(path, *a):
            calls.append(a)
            if a[0] == "branch":
                return next(call[2] for call in calls if call[:2] == ("switch", "-c"))
            return self.commit if a[0] == "rev-parse" else ""

        def discoverer(store, route, workspace, previous, marker):
            if not session_found:
                raise ValueError("Orca inventory did not show exactly one new session carrying the lease marker")
            agents = {"s-new": {"path": self.home, "state": "working", "agentType": "claude", "prompt": marker}}
            return "s-new", Inventory(True, self.trees, agents, names=self.names)
        with patch.dict(os.environ, {"LOCALAPPDATA": self.temp.name}),                 patch.object(successor, "CodexClient"), patch.object(successor, "collect_quotas"),                 patch.object(successor, "orca_executable", return_value="orca"),                 patch.object(successor, "no_paid_credentials", return_value=True),                 patch.object(successor, "inspect_worktrees", return_value=self.inventory),                 patch.object(successor, "git", fake_git):
            live = self.live_store()
            outcome = None
            try:
                outcome = successor.launch_successor(live, self.config, "technical-lead", self.fingerprint, run=completed,
                                                     run_git=fake_git, discoverer=discoverer)
            except ValueError as exc:
                outcome = str(exc)
            return live, outcome, calls

    def effective(self):
        route = json.loads(self.row["successor"])
        return {"ok": True, "result": {"launch": {"effective": {"agent": route["provider"], "model": route["model"],
                                                                 "effort": route["effort"]}}}}

    def test_the_live_transport_launches_once_adopts_the_marked_session_and_transfers_the_role(self):
        live, outcome, calls = self.launch(self.effective())
        self.assertIsInstance(outcome, dict, outcome)
        final = roles.snapshot(live)["technical-lead"]
        self.assertEqual((final["epoch"], final["state"], final["session"]), (2, "active", "s-new"))
        switch = [call for call in calls if call[:2] == ("switch", "-c")][0]
        self.assertTrue(switch[2].startswith("role-technical-lead-e2-"))
        self.assertEqual(switch[3], self.commit)
        with self.assertRaisesRegex(ValueError, "vacant"):  # a second launch cannot start another successor
            roles.reserve_successor(live, self.config, "technical-lead", self.inventory, authority=roles.ROLE_LIVE,
                                    confirmation=self.fingerprint, workspace="w")

    def test_unconfirmed_settings_nonzero_exit_or_missing_session_leave_the_lease_fenced(self):
        for reply, found, code in (({"ok": True, "result": {}}, True, 0), (self.effective(), False, 0), (self.effective(), True, 3),
                                   ({"ok": False}, True, 0)):
            live, outcome, _ = self.launch(reply, found, code)
            self.assertIn("positive reconciliation", str(outcome))
            self.assertEqual(roles.snapshot(live)["technical-lead"]["state"], "vacant")
            with live.connect() as db:
                self.assertEqual(db.execute("SELECT state FROM role_launches").fetchone()[0], "uncertain")
            with self.assertRaises(Exception):
                roles.reserve_successor(live, self.config, "technical-lead", self.inventory, authority=roles.ROLE_LIVE,
                                        confirmation=self.fingerprint, workspace="w")  # one open launch only
            self.tearDownLive(live)

    def tearDownLive(self, live):
        with live.connect() as db:
            db.execute("DELETE FROM role_launches")

    def test_launch_refuses_a_workspace_that_another_role_holds_or_a_working_duplicate(self):
        route = json.loads(self.row["successor"])
        pm = replace(self.config, management=replace(self.config.management, workspaces={
            **self.config.management.workspaces, ("project-manager", "claude"): "technical lead reserve"}))
        roles.claim(self.store, pm, "project-manager", session="s-pm", provider="claude", model="m", effort="high",
                    path=self.trees[self.home]["worktree"], branch="b", expect_epoch=0, now=self.now)
        chosen = successor.reusable_workspace(self.store, self.config, "technical-lead", self.row, route, self.inventory, self.clean)
        self.assertEqual(normalized_path(chosen), self.tl)  # the reserve workspace belongs to the Project Manager now
        busy = Inventory(True, self.trees, {"s-x": {"path": self.home, "state": "working", "agentType": "claude", "prompt": ""}}
                         | self.inventory.agents, names=self.names)
        live = replace_store(self)
        roles.approve_successor(live, self.config, "technical-lead", self.fingerprint)
        with self.assertRaisesRegex(ValueError, "Another management session is working"):
            roles.reserve_successor(live, self.config, "technical-lead", busy, authority=roles.ROLE_LIVE,
                                    confirmation=self.fingerprint, workspace="w")

    def test_recovery_itself_enforces_the_handoff_timeout(self):
        roles.begin_rotation(self.store, self.config, "project-manager", 0, "x", {}, self.now)  # no holder: ignored
        self.source("claude")
        roles.claim(self.store, self.config, "resource-control", session="s-rc", provider="claude", model="m", effort="high",
                    path=str(self.path / "rc"), branch="b", expect_epoch=0, now=self.now)
        roles.begin_rotation(self.store, self.config, "resource-control", 1, "context",
                             {"provider": "claude", "model": "m", "effort": "high", "estimate": 6}, self.now)
        evidence = roles.HandoffEvidence("d" * 40, True, 0)
        with self.assertRaisesRegex(ValueError, "outlasted"):
            roles.recover_handoff(self.store, self.config, "resource-control", 1, evidence, self.now + 5)
        roles.recover_handoff(self.store, self.config, "resource-control", 1, evidence, self.now + 901)


def replace_store(test):
    """A store whose directory is not named simulation, to exercise the live authority gate."""
    from tools.engineering_control.store import Store
    live = Store(Path(test.temp.name) / "live")
    with test.store.connect() as src, live.connect() as dst:
        src.backup(dst)
    return live


if __name__ == "__main__":
    unittest.main()
