"""Simulated validation for adaptive failover and exclusive management-role rotation."""

from dataclasses import replace
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import time
import unittest

from tools.engineering_control import roles
from tools.engineering_control.adapters import Inventory, normalized_path
from tools.engineering_control.config import FailoverPolicy, load_config
from tools.engineering_control.execution import _SUPERVISED, adopt_receipt, mark_submitting, release_unsubmitted, reserve
from tools.engineering_control.scheduler import evaluate
from tools.engineering_control.simulation import simulate_dispatch, simulate_rotation, synthetic_receipt
from tools.engineering_control.store import Store


ROOT = Path(__file__).resolve().parents[1]


class Base(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "simulation"
        self.store = Store(self.path)
        loaded = load_config(ROOT / "engineering-control.toml")
        self.config = replace(loaded, failover=replace(loaded.failover, enabled=True))
        self.now = time.time()
        self.inventory = Inventory(True, {}, {})

    def source(self, provider, short=20, weekly=30, age=0, reset=600):
        windows = [("5h", self.now - age, short, 300, self.now + reset),
                   ("week", self.now - age, weekly, 10080, self.now + reset + 100000)]
        self.store.record_source(provider, windows, "test")

    def lost(self, provider):
        self.store.record_source(provider, [], "test outage")

    def task(self, issue=1, role="backend", complexity="standard", approved=True):
        ident = self.store.enqueue(issue, role, "Scoped brief", self.config.routes[(role, complexity)], issue, [],
                                   self.config.base_ref)
        if approved:
            self.store.approve(ident, self.row(ident)["digest"])
        return ident

    def row(self, ident):
        return next(task for task in self.store.tasks() if task["id"] == ident)

    def plans(self, config=None, inventory=None):
        return evaluate(config or self.config, self.store.tasks(), self.store.quotas(), inventory or self.inventory,
                        "synchronized", False, self.now, self.path, self.store.calibration())


class FailoverTests(Base):
    def exhausted_codex(self, reset=20000):
        self.source("codex", short=96, weekly=30, reset=reset)
        self.source("claude")

    def test_default_configuration_ships_disabled_with_opt_in_alternates(self):
        loaded = load_config(ROOT / "engineering-control.toml")
        self.assertFalse(loaded.failover.enabled)
        self.assertNotIn(("backend", "complex"), loaded.failover.routes)
        self.assertNotIn(("qa", "complex"), loaded.failover.routes)
        self.assertEqual(FailoverPolicy().routes, {})

    def test_healthy_providers_never_fail_over(self):
        self.source("codex"), self.source("claude")
        ident = self.task()
        decision = self.plans()[ident]
        self.assertEqual((decision.action, decision.route, decision.fingerprint), ("would launch", None, None))
        self.assertIn("gpt-6.2-sol", decision.detail)

    def test_without_failover_an_exhausted_provider_blocks_everything_as_before(self):
        self.exhausted_codex()
        backend, frontend = self.task(1, "backend"), self.task(2, "frontend")
        plain = replace(self.config, failover=FailoverPolicy())
        plans = self.plans(plain)
        self.assertEqual(plans[backend].detail, "codex allowance or reserve limits admission")
        self.assertEqual(plans[frontend].detail, "codex allowance or reserve limits admission")

    def test_disabled_policy_only_explains_what_it_would_do(self):
        self.exhausted_codex()
        backend = self.task(1, "backend")
        decision = self.plans(replace(self.config, failover=replace(self.config.failover, enabled=False)))[backend]
        self.assertEqual(decision.action, "hold")
        self.assertIn("allowance", decision.detail)
        self.assertIn("failover disabled", decision.advisory)
        self.assertIn("claude/claude-sonnet-5-5", decision.advisory)
        self.assertIsNone(decision.route)

    def test_alternate_route_needs_its_own_approval_fingerprint(self):
        self.exhausted_codex()
        ident = self.task(1, "backend")
        held = self.plans()[ident]
        self.assertEqual(held.action, "hold")
        self.assertIn("needs approval", held.detail)
        self.assertEqual(len(held.fingerprint), 64)
        self.store.approve_failover(ident, "0" * 64)
        self.assertEqual(self.plans()[ident].action, "hold")  # a different fingerprint grants nothing
        self.store.approve_failover(ident, held.fingerprint)
        admitted = self.plans()[ident]
        self.assertEqual(admitted.action, "would launch")
        self.assertEqual(admitted.route["provider"], "claude")
        self.assertIn("claude-sonnet-5-5", admitted.arguments)
        self.assertNotIn("gpt-6.2-sol", admitted.arguments)
        self.store.revoke(ident)
        self.assertEqual(self.plans()[ident].action, "hold")

    def test_task_approval_is_still_required_before_any_failover(self):
        self.exhausted_codex()
        ident = self.task(1, "backend", approved=False)
        self.assertEqual(self.plans()[ident].detail, "human approval required for this brief and route")

    def test_short_waits_hold_instead_of_switching_provider(self):
        self.exhausted_codex(reset=600)  # resets inside the 45 minute wait threshold
        ident = self.task(1, "backend")
        decision = self.plans()[ident]
        self.assertEqual((decision.action, decision.route), ("hold", None))
        self.assertIn("waiting", decision.advisory)

    def test_brief_telemetry_loss_waits_but_a_sustained_outage_fails_over(self):
        self.source("claude")
        ident = self.task(1, "backend")
        self.lost("codex")
        self.assertEqual(self.plans()[ident].action, "hold")
        self.assertIsNone(self.plans()[ident].route)  # grace period has not elapsed
        self.store.set("outage_since:codex", self.now - 1200)
        self.assertEqual(self.plans()[ident].fingerprint is not None, True)
        self.assertEqual(self.plans()[ident].route["provider"], "claude")

    def test_stale_primary_telemetry_ages_into_failover(self):
        self.source("codex", age=1500)  # older than freshness and the outage grace
        self.source("claude")
        ident = self.task(1, "backend")
        self.assertEqual(self.plans()[ident].route["provider"], "claude")

    def test_alternate_provider_must_be_fresh_and_above_the_failover_reserve(self):
        self.source("codex", short=96, reset=20000)
        self.source("claude", short=72)  # 100 - 25 reserve - 72 = 3 points, below the estimate
        ident = self.task(1, "backend")
        self.assertEqual(self.plans()[ident].action, "hold")
        self.assertIsNone(self.plans()[ident].route)
        self.source("claude", short=20, age=1000)
        self.assertEqual(self.plans()[ident].action, "hold")

    def test_complex_work_has_no_alternate_and_stays_held(self):
        self.exhausted_codex()
        ident = self.task(1, "backend", "complex")
        decision = self.plans()[ident]
        self.assertEqual((decision.action, decision.route), ("hold", None))

    def test_degraded_peer_unblocks_the_healthy_provider_under_stricter_limits(self):
        self.exhausted_codex()
        ident = self.task(1, "frontend")
        decision = self.plans()[ident]
        self.assertEqual(decision.action, "would launch")
        self.assertIsNone(decision.route)
        self.assertIn("peer codex degraded", decision.detail)
        # The stricter reserve applies: Claude at 70% leaves 5 points, below a 7.8 point estimate.
        self.source("claude", short=70)
        self.assertEqual(self.plans()[ident].action, "hold")

    def test_peer_relaxation_is_not_available_while_failover_is_disabled(self):
        self.exhausted_codex()
        ident = self.task(1, "frontend")
        decision = self.plans(replace(self.config, failover=replace(self.config.failover, enabled=False)))[ident]
        self.assertEqual(decision.action, "hold")
        self.assertIn("codex allowance", decision.detail)

    def test_failover_cap_limits_concurrent_work(self):
        self.exhausted_codex()
        first, second = self.task(1, "frontend"), self.task(2, "frontend")
        plans = self.plans()  # the higher priority task is evaluated first
        self.assertEqual((plans[second].action, plans[first].action), ("would launch", "hold"))
        self.assertEqual(plans[first].detail, "concurrency limit")

    def test_failed_over_task_occupies_the_alternate_provider(self):
        self.exhausted_codex()
        ident = self.task(1, "backend")
        self.store.approve_failover(ident, self.plans()[ident].fingerprint)
        lease = reserve(self.store, self.config, ident, self.inventory)
        self.assertEqual(lease.task["provider"], "claude")
        row = self.row(ident)
        self.assertEqual((row["provider"], row["model"], row["state"]), ("claude", "claude-sonnet-5-5", "starting"))
        self.assertEqual(row["primary"]["provider"], "codex")
        self.assertIn("claude-sonnet-5-5", lease.arguments)

    def test_lease_pins_the_route_and_fails_closed_if_primary_recovers(self):
        self.exhausted_codex()
        ident = self.task(1, "backend")
        self.store.approve_failover(ident, self.plans()[ident].fingerprint)
        lease = reserve(self.store, self.config, ident, self.inventory)
        self.source("codex", short=20)  # the primary recovered before submission
        with self.assertRaisesRegex(ValueError, "Admission changed|Failover admission changed"):
            mark_submitting(self.store, self.config, lease, self.inventory)

    def test_submission_succeeds_while_failover_still_applies_and_settles_on_the_alternate(self):
        self.exhausted_codex()
        ident = self.task(1, "backend")
        self.store.approve_failover(ident, self.plans()[ident].fingerprint)
        receipt = simulate_dispatch(self.store, self.config, ident)
        self.assertIn("control-1-backend", receipt.branch)
        self.assertEqual(self.row(ident)["state"], "running")
        self.assertEqual(self.row(ident)["provider"], "claude")

    def test_supervised_failover_needs_the_exact_one_shot_confirmation(self):
        self.exhausted_codex()
        ident = self.task(1, "backend")
        fingerprint = self.plans()[ident].fingerprint
        self.store.approve_failover(ident, fingerprint)
        live = Store(Path(self.temp.name) / "live")
        # Reuse the same queue in a live-named store so the supervised authority path is exercised.
        for source in ("codex", "claude"):
            live.record_source(source, [("5h", self.now, 96 if source == "codex" else 20, 300, self.now + 20000),
                                        ("week", self.now, 30, 10080, self.now + 120000)], "test")
        live.enqueue(1, "backend", "Scoped brief", self.config.routes[("backend", "standard")], 1, [], self.config.base_ref)
        live.approve(ident, next(t for t in live.tasks() if t["id"] == ident)["digest"])
        live.approve_failover(ident, fingerprint)
        commit = "a" * 40
        with self.assertRaisesRegex(ValueError, "failover fingerprint"):
            reserve(live, self.config, ident, self.inventory, authority=_SUPERVISED, confirmation=("start", live.tasks()[0]["digest"]),
                    launch_commit=commit)
        with self.assertRaisesRegex(ValueError, "failover fingerprint"):
            reserve(live, self.config, ident, self.inventory, authority=_SUPERVISED, confirmation=("start", live.tasks()[0]["digest"]),
                    launch_commit=commit, failover_confirmation="f" * 64)
        lease = reserve(live, self.config, ident, self.inventory, authority=_SUPERVISED,
                        confirmation=("start", live.tasks()[0]["digest"]), launch_commit=commit,
                        failover_confirmation=fingerprint)
        self.assertEqual(lease.task["provider"], "claude")

    def test_confirmation_for_a_failover_that_no_longer_applies_is_rejected(self):
        self.source("codex"), self.source("claude")
        ident = self.task(1, "backend")
        live = Store(Path(self.temp.name) / "live")
        for source in ("codex", "claude"):
            live.record_source(source, [("5h", self.now, 20, 300, self.now + 600), ("week", self.now, 30, 10080, self.now + 100000)], "test")
        live.enqueue(1, "backend", "Scoped brief", self.config.routes[("backend", "standard")], 1, [], self.config.base_ref)
        digest = live.tasks()[0]["digest"]
        live.approve(ident, digest)
        with self.assertRaisesRegex(ValueError, "failover fingerprint"):
            reserve(live, self.config, ident, self.inventory, authority=_SUPERVISED, confirmation=("start", digest),
                    launch_commit="a" * 40, failover_confirmation="f" * 64)

    def test_released_unsubmitted_lease_returns_the_task_to_its_configured_route(self):
        self.exhausted_codex()
        ident = self.task(1, "backend")
        self.store.approve_failover(ident, self.plans()[ident].fingerprint)
        lease = reserve(self.store, self.config, ident, self.inventory, now=self.now)
        release_unsubmitted(self.store, lease.id, self.inventory, now=self.now + 120)
        self.assertEqual(self.row(ident)["provider"], "codex")
        self.assertIsNone(self.row(ident)["failover"])

    def test_interrupted_failover_worker_replaces_from_its_checkpoint_and_can_fail_back(self):
        self.exhausted_codex()
        ident = self.task(1, "backend")
        self.store.approve_failover(ident, self.plans()[ident].fingerprint)
        simulate_dispatch(self.store, self.config, ident)
        path = normalized_path(str(self.path / "worktree"))
        commit = "b" * 40
        fingerprint = self.store.checkpoint(ident, "interrupted", "s1", "d1", "r1", path, "feature/task", commit, True,
                                            "Finish the remaining step")
        self.store.approve(ident, fingerprint)
        self.assertEqual(self.row(ident)["provider"], "codex")  # failback is the default after interruption
        self.source("codex", short=20)
        inventory = Inventory(True, {path: {"branch": "refs/heads/feature/task", "HEAD": commit}}, {},
                              frozenset({"d1"}), frozenset({path}))
        decision = self.plans(inventory=inventory)[ident]
        self.assertEqual((decision.action, decision.route), ("would restore", None))

    def test_effective_route_is_kept_for_completed_failover_work_and_accounting(self):
        self.exhausted_codex()
        ident = self.task(1, "backend")
        self.store.approve_failover(ident, self.plans()[ident].fingerprint)
        simulate_dispatch(self.store, self.config, ident)
        self.store.checkpoint(ident, "done", None, None, None, None, None, None, True)
        done = self.row(ident)
        self.assertEqual((done["provider"], done["failover"] is not None), ("claude", True))

    def test_cli_approves_only_the_live_derived_fingerprint(self):
        from tools.engineering_control.__main__ import dispatch_plans
        self.exhausted_codex()
        ident = self.task(1, "backend")
        plan = dispatch_plans(self.store, self.config, True)[ident]
        self.assertEqual(plan.action, "hold")
        self.assertIsNotNone(plan.fingerprint)


class RoleTests(Base):
    def claim(self, role="technical-lead", session="s-old", provider="codex", expect=0, inventory=None, **extra):
        return roles.claim(self.store, self.config, role, session=session, provider=provider, model="m", effort="high",
                           path=str(self.path / role), branch=f"b/{role}", expect_epoch=expect, now=self.now,
                           inventory=inventory, **extra)

    def both(self, codex=20, claude=20):
        self.source("codex", short=codex)
        self.source("claude", short=claude)

    def inventory_for(self, role, session, state="done"):
        return Inventory(True, {}, {session: {"path": normalized_path(str(self.path / role)), "state": state, "agentType": "codex"}})

    def rotate(self, role="technical-lead", at=None):
        row = roles.snapshot(self.store)[role]
        successor = roles.choose_successor(self.config, row, "context", self.store.quotas(), self.now)
        self.assertTrue(roles.begin_rotation(self.store, self.config, role, row["epoch"], "context", successor, self.now))
        return row, successor

    def test_claim_is_exclusive_and_compare_and_swap(self):
        self.assertEqual(self.claim(), 1)
        with self.assertRaisesRegex(ValueError, "active at epoch 1"):
            self.claim(session="s-other", expect=0)
        with self.assertRaisesRegex(ValueError, "active at epoch 1"):
            self.claim(session="s-other", expect=1)

    def test_one_session_cannot_hold_two_roles_and_unknown_roles_are_refused(self):
        self.claim()
        with self.assertRaisesRegex(ValueError, "already holds another"):
            self.claim(role="project-manager", session="s-old")
        with self.assertRaisesRegex(ValueError, "Unknown management role"):
            self.claim(role="release-manager", session="s-x")

    def test_claim_requires_orca_proof_when_inventory_is_supplied(self):
        with self.assertRaisesRegex(ValueError, "cannot prove"):
            self.claim(inventory=Inventory(True, {}, {}))
        self.assertEqual(self.claim(inventory=self.inventory_for("technical-lead", "s-old", "working")), 1)

    def test_fencing_rejects_stale_epochs_after_a_handoff(self):
        self.both()
        self.claim()
        roles.require_owner(self.store, "technical-lead", 1)
        with self.assertRaisesRegex(ValueError, "Fenced"):
            roles.require_owner(self.store, "technical-lead", None)
        with self.assertRaisesRegex(ValueError, "Fenced"):
            roles.require_owner(self.store, "technical-lead", 7)
        simulate_rotation(self.store, self.config, "technical-lead", now=self.now)
        with self.assertRaisesRegex(ValueError, "Fenced"):
            roles.require_owner(self.store, "technical-lead", 1)  # the previous holder is fenced out
        with self.assertRaisesRegex(ValueError, "Fenced"):
            roles.renew(self.store, self.config, "technical-lead", "s-old", 1, self.now)
        roles.require_owner(self.store, "technical-lead", 2)

    def test_empty_registry_leaves_existing_workflows_unguarded(self):
        roles.require_owner(self.store, "technical-lead", None)

    def test_context_thresholds_warn_then_rotate_and_ignore_stale_or_missing_evidence(self):
        self.both()
        self.claim()
        row = roles.snapshot(self.store)["technical-lead"]
        decide = lambda: roles.evaluate_rotation(self.config, row, roles.latest_context(self.store, "technical-lead", 1),
                                                 self.store.quotas(), self.now)
        self.assertEqual(decide().action, "none")
        roles.record_context(self.store, "s-old", 62, "reported", self.now)
        self.assertEqual(decide().action, "warn")
        roles.record_context(self.store, "s-old", 76, "reported", self.now + 1)
        self.assertEqual((decide().action, decide().reason), ("rotate", "context"))
        self.assertEqual(decide().successor["provider"], "codex")  # the same provider first while it is healthy
        self.now += 3600
        self.both()
        self.assertNotEqual(decide().reason, "context")  # an old reading proves nothing about the present
        self.assertFalse(roles.record_context(self.store, "s-nobody", 90, "reported", self.now))
        self.assertFalse(roles.record_context(self.store, "s-old", 101, "reported", self.now))

    def test_quota_exhaustion_rotates_to_the_other_provider(self):
        self.both(codex=93)  # 100 - 5 floor - 93 = 2 points, below the 3 point handoff cost
        self.claim(provider="codex")
        row = roles.snapshot(self.store)["technical-lead"]
        decision = roles.evaluate_rotation(self.config, row, None, self.store.quotas(), self.now)
        self.assertEqual((decision.action, decision.reason, decision.successor["provider"]), ("rotate", "quota", "claude"))

    def test_rotation_holds_when_no_provider_can_admit_a_successor(self):
        self.both(codex=93, claude=96)
        self.claim(provider="codex")
        row = roles.snapshot(self.store)["technical-lead"]
        decision = roles.evaluate_rotation(self.config, row, None, self.store.quotas(), self.now)
        self.assertEqual(decision.action, "hold")

    def test_expired_lease_only_warns_and_never_rotates_a_possibly_live_holder(self):
        self.both()
        self.claim()
        row = roles.snapshot(self.store)["technical-lead"]
        late = self.now + self.config.management.lease_seconds + 5
        self.store.record_source("codex", [("5h", late, 20, 300, late + 600), ("week", late, 30, 10080, late + 99999)], "t")
        self.store.record_source("claude", [("5h", late, 20, 300, late + 600), ("week", late, 30, 10080, late + 99999)], "t")
        decision = roles.evaluate_rotation(self.config, row, None, self.store.quotas(), late)
        self.assertEqual((decision.action, decision.reason), ("warn", "lease"))

    def test_handoff_needs_clean_current_committed_evidence(self):
        self.both()
        self.claim()
        row, _ = self.rotate()
        commit = "c" * 40
        started = int(self.now)
        record = lambda evidence, sha=commit: roles.record_handoff(self.store, self.config, "technical-lead", 1, sha, evidence)
        with self.assertRaisesRegex(ValueError, "clean commit"):
            record(roles.HandoffEvidence(commit, False, started + 5))
        with self.assertRaisesRegex(ValueError, "clean commit"):
            record(roles.HandoffEvidence("d" * 40, True, started + 5))
        with self.assertRaisesRegex(ValueError, "clean commit"):
            record(roles.HandoffEvidence(commit, True, started - 100))  # a handoff from before this rotation
        with self.assertRaisesRegex(ValueError, "clean commit"):
            record(roles.HandoffEvidence("short", True, started + 5), "short")
        record(roles.HandoffEvidence(commit, True, started + 5))
        self.assertEqual(roles.snapshot(self.store)["technical-lead"]["state"], "handoff_ready")

    def test_vacating_requires_a_quiescent_holder_in_available_inventory(self):
        self.both()
        self.claim()
        row, _ = self.rotate()
        roles.record_handoff(self.store, self.config, "technical-lead", 1, "c" * 40, roles.HandoffEvidence("c" * 40, True, self.now + 1))
        for inventory in (Inventory(False, {}, {}), self.inventory_for("technical-lead", "s-old", "working")):
            with self.assertRaisesRegex(ValueError, "still working or Orca inventory"):
                roles.confirm_exit(self.store, self.config, "technical-lead", 1, inventory, self.now)
        roles.confirm_exit(self.store, self.config, "technical-lead", 1, self.inventory_for("technical-lead", "s-old"), self.now)
        self.assertEqual(roles.snapshot(self.store)["technical-lead"]["state"], "vacant")

    def test_unclean_vacate_needs_expired_lease_and_an_operator_commit(self):
        self.both()
        self.claim()
        quiet = Inventory(True, {}, {})
        with self.assertRaisesRegex(ValueError, "Vacating needs"):
            roles.confirm_exit(self.store, self.config, "technical-lead", 1, quiet, self.now, unclean_commit="e" * 40)
        late = self.now + self.config.management.lease_seconds + 1
        with self.assertRaisesRegex(ValueError, "Vacating needs"):
            roles.confirm_exit(self.store, self.config, "technical-lead", 1, quiet, late)
        roles.confirm_exit(self.store, self.config, "technical-lead", 1, quiet, late, unclean_commit="e" * 40)
        row = roles.snapshot(self.store)["technical-lead"]
        self.assertEqual((row["state"], row["unclean"]), ("vacant", 1))
        with self.assertRaisesRegex(ValueError, "acknowledge"):
            self.claim(session="s-new", provider="claude", expect=1, handoff_commit="e" * 40)
        self.assertEqual(self.claim(session="s-new", provider="claude", expect=1, handoff_commit="e" * 40,
                                    acknowledge_unclean=True), 2)

    def test_manual_claim_after_a_handoff_must_name_the_recorded_commit(self):
        self.both()
        self.claim()
        self.rotate()
        roles.record_handoff(self.store, self.config, "technical-lead", 1, "c" * 40, roles.HandoffEvidence("c" * 40, True, self.now + 1))
        roles.confirm_exit(self.store, self.config, "technical-lead", 1, self.inventory_for("technical-lead", "s-old"), self.now)
        with self.assertRaisesRegex(ValueError, "vacant at epoch 1"):
            self.claim(session="s-new", expect=0, handoff_commit="c" * 40)  # a stale view of the role loses the race
        with self.assertRaisesRegex(ValueError, "handoff commit"):
            self.claim(session="s-new", expect=1)
        with self.assertRaisesRegex(ValueError, "handoff commit"):
            self.claim(session="s-new", expect=1, handoff_commit="d" * 40)
        self.assertEqual(self.claim(session="s-new", provider="claude", expect=1, handoff_commit="c" * 40), 2)

    def prepare_vacant(self):
        self.both()
        self.claim()
        row, successor = self.rotate()
        roles.record_handoff(self.store, self.config, "technical-lead", 1, "c" * 40, roles.HandoffEvidence("c" * 40, True, self.now + 1))
        inventory = self.inventory_for("technical-lead", "s-old")
        roles.confirm_exit(self.store, self.config, "technical-lead", 1, inventory, self.now)
        return inventory

    def test_successor_launch_requires_approval_admission_and_quiescent_predecessor(self):
        inventory = self.prepare_vacant()
        with self.assertRaisesRegex(ValueError, "approval required"):
            roles.reserve_successor(self.store, self.config, "technical-lead", inventory, self.now)
        fingerprint = roles.successor_fingerprint(self.config, roles.snapshot(self.store)["technical-lead"])
        with self.assertRaisesRegex(ValueError, "does not match"):
            roles.approve_successor(self.store, self.config, "technical-lead", "0" * 64)
        roles.approve_successor(self.store, self.config, "technical-lead", fingerprint)
        with self.assertRaisesRegex(ValueError, "still addressable"):
            roles.reserve_successor(self.store, self.config, "technical-lead",
                                    self.inventory_for("technical-lead", "s-old", "working"), self.now)
        self.source("codex", short=99), self.source("claude", short=99)
        with self.assertRaisesRegex(ValueError, "admission failed"):
            roles.reserve_successor(self.store, self.config, "technical-lead", inventory, self.now)

    def test_route_change_invalidates_a_pending_approval(self):
        inventory = self.prepare_vacant()
        row = roles.snapshot(self.store)["technical-lead"]
        roles.approve_successor(self.store, self.config, "technical-lead", roles.successor_fingerprint(self.config, row))
        self.source("codex", short=99)  # the approved provider is no longer admissible
        self.assertEqual(roles.plan_successor(self.store, self.config, "technical-lead", self.now)["provider"], "claude")
        with self.assertRaisesRegex(ValueError, "approval required"):
            roles.reserve_successor(self.store, self.config, "technical-lead", inventory, self.now)

    def test_live_successor_launch_is_unavailable_until_a_transport_is_approved(self):
        live = Store(Path(self.temp.name) / "live")
        with self.assertRaisesRegex(ValueError, "supervised transport"):
            roles.reserve_successor(live, self.config, "technical-lead", self.inventory, self.now)

    def test_successor_lease_is_single_use_and_adoption_is_the_claim(self):
        inventory = self.prepare_vacant()
        row = roles.snapshot(self.store)["technical-lead"]
        roles.approve_successor(self.store, self.config, "technical-lead", roles.successor_fingerprint(self.config, row))
        lease = roles.reserve_successor(self.store, self.config, "technical-lead", inventory, self.now)
        with self.assertRaises(sqlite_error()):
            roles.reserve_successor(self.store, self.config, "technical-lead", inventory, self.now)  # one open launch only
        with self.assertRaisesRegex(ValueError, "open for this role"):
            self.claim(session="s-intruder", expect=1, handoff_commit="c" * 40)
        roles.mark_successor_submitting(self.store, self.config, lease, inventory, self.now)
        with self.assertRaisesRegex(ValueError, "expired or already used"):
            roles.mark_successor_submitting(self.store, self.config, lease, inventory, self.now)
        good = roles.SuccessorReceipt("s-new", f"x/{lease.marker}", f"b/{lease.marker}", "c" * 40, **{
            k: lease.route[k] for k in ("provider", "model", "effort")})
        for bad in (replace(good, session="s-old"), replace(good, commit="d" * 40), replace(good, path="x/other", branch="b/other"),
                    replace(good, model="not-approved")):
            with self.assertRaisesRegex(ValueError, "conflicts"):
                roles.adopt_successor(self.store, self.config, lease.id, bad, now=self.now)
        roles.adopt_successor(self.store, self.config, lease.id, good, now=self.now)
        final = roles.snapshot(self.store)["technical-lead"]
        self.assertEqual((final["epoch"], final["state"], final["session"]), (2, "active", "s-new"))
        with self.assertRaises(ValueError):
            roles.adopt_successor(self.store, self.config, lease.id, good, now=self.now)  # replay is refused

    def test_lost_receipt_stays_fenced_until_inventory_proves_the_successor(self):
        inventory = self.prepare_vacant()
        row = roles.snapshot(self.store)["technical-lead"]
        roles.approve_successor(self.store, self.config, "technical-lead", roles.successor_fingerprint(self.config, row))
        lease = roles.reserve_successor(self.store, self.config, "technical-lead", inventory, self.now)
        roles.mark_successor_submitting(self.store, self.config, lease, inventory, self.now)
        roles.mark_successor_uncertain(self.store, lease.id)
        receipt = roles.SuccessorReceipt("s-new", f"x/{lease.marker}", f"b/{lease.marker}", "c" * 40,
                                         **{k: lease.route[k] for k in ("provider", "model", "effort")})
        with self.assertRaisesRegex(ValueError, "does not match a submitted"):
            roles.adopt_successor(self.store, self.config, lease.id, receipt, now=self.now)
        proof = Inventory(True, {}, {"s-new": {"path": normalized_path(receipt.path), "state": "working", "agentType": "claude"}})
        roles.adopt_successor(self.store, self.config, lease.id, receipt, proof, self.now)
        self.assertEqual(roles.snapshot(self.store)["technical-lead"]["epoch"], 2)

    def test_expired_unsubmitted_successor_lease_is_released_after_reconciliation(self):
        inventory = self.prepare_vacant()
        row = roles.snapshot(self.store)["technical-lead"]
        roles.approve_successor(self.store, self.config, "technical-lead", roles.successor_fingerprint(self.config, row))
        lease = roles.reserve_successor(self.store, self.config, "technical-lead", inventory, self.now)
        with self.assertRaisesRegex(ValueError, "positive reconciliation"):
            roles.release_unsubmitted_successor(self.store, lease.id, inventory, self.now)
        roles.release_unsubmitted_successor(self.store, lease.id, inventory, self.now + 120)
        again = roles.reserve_successor(self.store, self.config, "technical-lead", inventory, self.now + 121)
        self.assertNotEqual(again.id, lease.id)

    def test_full_simulated_rotation_changes_hands_exactly_once(self):
        self.both(codex=93)
        self.claim(provider="codex")
        result = simulate_rotation(self.store, self.config, "technical-lead", now=self.now)
        self.assertEqual(result["epoch"], 2)
        self.assertEqual(result["successor"]["provider"], "claude")  # adaptive: codex had no handoff headroom
        with self.assertRaisesRegex(ValueError, "active role holder"):
            simulate_rotation(self.store, self.config, "project-manager", now=self.now)
        self.assertEqual(roles.snapshot(self.store)["technical-lead"]["session"], result["successor"]["session"])

    def test_concurrent_claims_have_exactly_one_winner(self):
        from concurrent.futures import ThreadPoolExecutor

        def attempt(index):
            try:
                return self.claim(session=f"s-{index}", expect=0)
            except ValueError as exc:
                return str(exc)
        with ThreadPoolExecutor(6) as pool:
            outcomes = list(pool.map(attempt, range(6)))
        self.assertEqual(sum(1 for item in outcomes if item == 1), 1)
        self.assertEqual(roles.snapshot(self.store)["technical-lead"]["epoch"], 1)

    def test_tick_advances_only_read_only_steps_and_never_launches(self):
        self.both()
        self.claim()
        roles.record_context(self.store, "s-old", 80, "reported", self.now)
        commit = "c" * 40
        evidence = lambda path: roles.HandoffEvidence(commit, True, self.now + 5)
        quiet = self.inventory_for("technical-lead", "s-old")
        report = roles.management_tick(self.store, self.config, quiet, self.now, evidence)
        self.assertEqual(report["technical-lead"].action, "rotating")
        self.assertEqual(roles.snapshot(self.store)["technical-lead"]["state"], "rotating")
        report = roles.management_tick(self.store, self.config, quiet, self.now + 1, evidence)
        self.assertEqual(report["technical-lead"].action, "handoff_ready")
        report = roles.management_tick(self.store, self.config, quiet, self.now + 2, evidence)
        self.assertEqual(report["technical-lead"].action, "vacant")
        with self.store.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM role_launches").fetchone()[0], 0)
        row = roles.snapshot(self.store)["technical-lead"]
        self.assertTrue(row["successor"] and not row["successor_approved"])

    def test_tick_waits_for_a_working_holder_and_an_uncommitted_handoff(self):
        self.both()
        self.claim()
        roles.record_context(self.store, "s-old", 80, "reported", self.now)
        dirty = lambda path: roles.HandoffEvidence("c" * 40, False, self.now + 5)
        working = self.inventory_for("technical-lead", "s-old", "working")
        roles.management_tick(self.store, self.config, working, self.now, dirty)
        self.assertEqual(roles.management_tick(self.store, self.config, working, self.now + 1, dirty)["technical-lead"].action, "rotating")
        clean = lambda path: roles.HandoffEvidence("c" * 40, True, self.now + 5)
        self.assertEqual(roles.management_tick(self.store, self.config, working, self.now + 2, clean)["technical-lead"].action, "handoff_ready")
        self.assertEqual(roles.management_tick(self.store, self.config, working, self.now + 3, clean)["technical-lead"].action, "handoff_ready")

    def test_real_git_evidence_reads_a_clean_committed_handoff(self):
        repo = Path(self.temp.name) / "repo"
        (repo / "docs").mkdir(parents=True)
        run = lambda *a: subprocess.run(["git", "-C", str(repo), *a], check=True, capture_output=True, encoding="utf-8").stdout.strip()
        run("init", "-q")
        run("config", "user.email", "t@example.invalid")
        run("config", "user.name", "t")
        (repo / "docs" / "HANDOFF.md").write_text("x")
        run("add", "-A"), run("commit", "-q", "-m", "handoff")
        evidence = roles.collect_handoff_evidence(str(repo))
        self.assertEqual((evidence.head, evidence.clean), (run("rev-parse", "HEAD"), True))
        self.assertGreater(evidence.changed, 0)
        (repo / "stray.txt").write_text("dirty")
        self.assertFalse(roles.collect_handoff_evidence(str(repo)).clean)

    def test_status_line_context_feeds_the_holders_observation(self):
        from tools.engineering_control.__main__ import record_claude_status_line
        self.both()
        self.claim(session="claude-session")
        payload = json.dumps({"session_id": "claude-session", "context_window": {"used_percentage": 71.5}})
        record_claude_status_line(self.store, payload)
        self.assertEqual(roles.latest_context(self.store, "technical-lead", 1)["used"], 71.5)
        derived = json.dumps({"session_id": "claude-session", "context_window": {
            "context_window_size": 200000, "current_usage": {"input_tokens": 100000, "cache_read_input_tokens": 50000}}})
        record_claude_status_line(self.store, derived)
        self.assertEqual(roles.latest_context(self.store, "technical-lead", 1)["used"], 75.0)
        record_claude_status_line(self.store, json.dumps({"session_id": "unrelated", "context_window": {"used_percentage": 99}}))
        self.assertIsNone(roles.latest_context(self.store, "project-manager", 0))


def sqlite_error():
    import sqlite3
    return sqlite3.IntegrityError


if __name__ == "__main__":
    unittest.main()
