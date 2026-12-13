"""CLI entry point for the dry-run controller."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import time

from .adapters import Inventory, inspect_worktrees, run_json, window
from .config import MODES, ROLES, load_config
from .report import local_interpretation, quota_lines, sanitized_plan
from . import roles
from .scheduler import evaluate, freshness
from .store import Store


# Commands that change queue, approvals or launches. Once a Technical Lead holds the role, they carry its epoch.
GUARDED = frozenset({"enqueue", "approve", "revoke", "supervised-launch", "checkpoint", "mode", "unpause",
                     "record-consumption"})


def parse_args():
    parser = argparse.ArgumentParser(description="Repository-scoped engineering controller (dry run only)")
    parser.add_argument("--config", type=Path, default=Path("engineering-control.toml"))
    parser.add_argument("--simulation", action="store_true", help="Use separate local state for synthetic data")
    parser.add_argument("--epoch", type=int, help="Fencing epoch of the role holder")
    parser.add_argument("--operator", action="store_true", help="Human override of the role guard; recorded as an event")
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("run", "status", "plan", "state-path", "events", "pause", "unpause"):
        commands.add_parser(name)
    commands.add_parser("mode").add_argument("mode", choices=MODES)
    enqueue = commands.add_parser("enqueue")
    enqueue.add_argument("issue", type=int)
    enqueue.add_argument("role", choices=ROLES)
    enqueue.add_argument("--spec-file", type=Path, required=True)
    enqueue.add_argument("--complexity", choices=("low", "standard", "complex"), default="standard")
    enqueue.add_argument("--priority", default=0, type=int)
    enqueue.add_argument("--depends-on", action="append", default=[])
    enqueue.add_argument("--lane")
    approve = commands.add_parser("approve")
    approve.add_argument("id")
    approve.add_argument("fingerprint")
    commands.add_parser("revoke").add_argument("id")
    commands.add_parser("simulate-dispatch").add_argument("id")
    supervised = commands.add_parser("supervised-launch")
    supervised.add_argument("id")
    supervised.add_argument("action", choices=("start", "replace"))
    supervised.add_argument("fingerprint")
    supervised.add_argument("--run-id", required=True)
    supervised.add_argument("--failover-fingerprint")
    role = commands.add_parser("role")
    role.add_argument("action", choices=("status", "claim", "renew", "context", "plan", "tick", "approve", "vacate", "simulate", "launch", "reconcile"))
    role.add_argument("name", nargs="?")
    role.add_argument("fingerprint", nargs="?")
    for key in ("session", "provider", "model", "effort", "path", "branch", "handoff-commit", "commit"):
        role.add_argument(f"--{key}")
    role.add_argument("--expect-epoch", type=int, default=0)
    role.add_argument("--percent", type=float)
    role.add_argument("--acknowledge-unclean", action="store_true")
    role.add_argument("--accept-unverified-settings", action="store_true")
    checkpoint = commands.add_parser("checkpoint")
    checkpoint.add_argument("id")
    checkpoint.add_argument("state", choices=("starting", "running", "uncertain", "interrupted", "failed", "done"))
    for key in ("session", "dispatch", "run-id", "path", "branch", "commit"):
        checkpoint.add_argument(f"--{key}")
    checkpoint.add_argument("--exit-confirmed", action="store_true")
    checkpoint.add_argument("--resume-note-file", type=Path)
    report = commands.add_parser("report")
    report.add_argument("--ollama", action="store_true")
    report.add_argument("--publishable", action="store_true")
    measurement = commands.add_parser("record-consumption")
    measurement.add_argument("id")
    measurement.add_argument("cohort")
    measurement.add_argument("--before", type=Path, required=True)
    measurement.add_argument("--after", type=Path, required=True)
    measurement.add_argument("--single-route", action="store_true")
    commands.add_parser("claude-status-line").add_argument("--original-file", type=Path, required=True)
    return parser.parse_args()


def record_claude_status_line(store, payload):
    report = json.loads(payload)
    session = report.get("session_id")
    model = (report.get("model") or {}).get("id")
    current = (report.get("context_window") or {}).get("current_usage") or {}
    seen = time.time()
    fields = ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")
    if isinstance(session, str) and session:
        prompt = report.get("prompt_id")
        sample = prompt if isinstance(prompt, str) else hashlib.sha256(json.dumps(current, sort_keys=True).encode()).hexdigest()
        counts = [current.get(field) for field in fields]
        store.metric("claude", session, sample, seen, model if isinstance(model, str) else None, counts)
    size = (report.get("context_window") or {}).get("context_window_size")
    used = (report.get("context_window") or {}).get("used_percentage")
    if type(used) not in (int, float) and type(size) is int and size > 0 and current:
        tokens = sum(value for field in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")
                     if type(value := current.get(field)) is int and value >= 0)
        used = min(100, 100 * tokens / size)
    if isinstance(session, str) and session and type(used) in (int, float):
        roles.record_context(store, session, used, "claude-status-line", seen)
    windows = {}
    for name in ("five_hour", "seven_day"):
        row = (report.get("rate_limits") or {}).get(name)
        if isinstance(row, dict):
            used, resets = row.get("used_percentage"), row.get("resets_at")
            if type(used) in (int, float) and type(resets) in (int, float) and 0 <= used <= 100 and 0 < resets < 1e12:
                windows[name] = [used, resets]
    if windows:
        # These snapshots cannot attest which Orca account will be charged.
        store.set("claude_status_line_advisory", {"received": seen, "windows": windows})


def wrap_status_line(directory, path):
    original = path.read_text(encoding="utf-8-sig").strip()
    if not original or "claude-status-line" in original:
        raise ValueError("Supply the exact pre-existing status-line command in a private file")
    payload = sys.stdin.buffer.read()
    try:
        if len(payload) <= 524_288:
            record_claude_status_line(Store(directory), payload)
    except (OSError, ValueError, TypeError, AttributeError, sqlite3.Error):
        pass  # The original status line still receives the complete input.
    # This command is explicitly supplied by the operator and already trusted as their status line.
    return subprocess.run(original, shell=True, input=payload, check=False).returncode


def dispatch_plans(store, config, simulation):
    tasks = store.tasks()
    inventory = Inventory(True, {}, {}) if simulation else inspect_worktrees(tasks)
    return evaluate(config, tasks, store.quotas(), inventory, store.get("mode", MODES[0]),
                    store.get("paused", False), time.time(), store.directory, store.calibration())


def output_plans(store, config, simulation):
    print(json.dumps({ident: {"action": decision.action, "detail": decision.detail}
                      | ({"failover": decision.route, "failover_fingerprint": decision.fingerprint}
                         if decision.fingerprint else {})
                      | ({"advisory": decision.advisory} if decision.advisory else {})
                      for ident, decision in dispatch_plans(store, config, simulation).items()}, indent=2))


def consumption_snapshot(path, provider):
    source = json.loads(path.read_text(encoding="utf-8-sig"))[provider]
    if not isinstance(source, dict):
        raise ValueError("Expected a provider-keyed account snapshot")
    verified = {}
    for name, row in source.items():
        if not isinstance(row, dict):
            raise ValueError("Expected an account quota window")
        label, observed, used, minutes, resets = window(name, row.get("observed"), row.get("used"),
                                                        row.get("minutes"), row.get("resets"))
        verified[label] = {"observed": observed, "used": used, "minutes": minutes, "resets": resets}
    return verified


def role_command(store, config, args):
    action, name = args.action, args.name
    simulation = store.directory.name == "simulation"
    if action in ("approve", "vacate", "launch", "reconcile"):
        roles.require_owner(store, name, args.epoch)
    if action == "status":
        print(json.dumps(roles.snapshot(store), indent=2))
    elif action == "plan":
        now, quotas = time.time(), store.quotas()
        print(json.dumps({role: rotation_json(roles.evaluate_rotation(
            config, row, roles.latest_context(store, role, row["epoch"]), quotas, now))
            for role, row in roles.snapshot(store).items()}, indent=2))
    elif action == "tick":
        inventory = Inventory(True, {}, {}) if simulation else inspect_worktrees(store.tasks())
        print(json.dumps({role: rotation_json(item)
                          for role, item in roles.management_tick(store, config, inventory).items()}, indent=2))
    elif action == "claim":
        inventory = None if simulation else inspect_worktrees(store.tasks())
        print(roles.claim(store, config, name, session=args.session, provider=args.provider, model=args.model,
                          effort=args.effort, path=args.path, branch=args.branch, expect_epoch=args.expect_epoch,
                          inventory=inventory, handoff_commit=args.handoff_commit,
                          acknowledge_unclean=args.acknowledge_unclean))
    elif action == "renew":
        roles.renew(store, config, name, args.session, args.epoch)
    elif action == "context":
        roles.require_owner(store, name, args.epoch)
        if not args.session or not roles.record_context(store, args.session, args.percent, "reported"):
            raise ValueError("Report context for the session that holds the role")
    elif action == "approve":
        roles.approve_successor(store, config, name, args.fingerprint)
    elif action == "vacate":
        inventory = Inventory(True, {}, {}) if simulation else inspect_worktrees(store.tasks())
        roles.confirm_exit(store, config, name, args.epoch, inventory, unclean_commit=args.commit)
    elif action == "launch":
        from .successor import launch_successor
        if simulation:
            raise ValueError("Supervised launch uses the verified live subscription profile")
        print(json.dumps(launch_successor(store, config, name, args.fingerprint), indent=2))
    elif action == "reconcile":
        from .successor import reconcile_successor
        print(json.dumps(reconcile_successor(store, config, name, accept_unverified_settings=args.accept_unverified_settings), indent=2))
    elif action == "simulate":
        if not simulation:
            raise ValueError("This command requires --simulation")
        from .simulation import simulate_rotation
        print(json.dumps(simulate_rotation(store, config, name), indent=2))
    return 0


def rotation_json(item):
    return {key: value for key, value in item.__dict__.items() if value is not None}


def run(args):
    config = load_config(args.config)
    directory = config.state_directory
    if args.simulation:
        directory /= "simulation"
    if args.command == "state-path":
        print(directory)
        return 0
    if args.command == "claude-status-line":
        return wrap_status_line(directory, args.original_file)
    store = Store(directory)
    command = args.command
    if command in GUARDED:
        if args.operator:
            store.note("role", f"operator override used for {command}")
        else:
            roles.require_owner(store, "technical-lead", args.epoch)
    if command == "role":
        return role_command(store, config, args)
    if command == "run":
        from .dashboard import dashboard
        dashboard(store, config, args.simulation)
    elif command == "enqueue":
        if not args.simulation:
            issue = run_json(["gh", "issue", "view", str(args.issue), "--repo", config.repo, "--json", "state,number"])
            if issue.get("state") != "OPEN" or issue.get("number") != args.issue:
                raise ValueError("Queue an open issue in the configured repository")
        ident = store.enqueue(args.issue, args.role, args.spec_file.read_text(encoding="utf-8-sig"),
                              config.routes[(args.role, args.complexity)], args.priority,
                              args.depends_on, config.base_ref, args.lane)
        task = next(task for task in store.tasks() if task["id"] == ident)
        print(f"{ident} {task['digest']}")
    elif command == "approve":
        try:
            store.approve(args.id, args.fingerprint)
        except ValueError:
            # A failover plan is approved only when the live plan currently derives this exact fingerprint.
            decision = dispatch_plans(store, config, args.simulation).get(args.id)
            if not decision or not decision.fingerprint or decision.fingerprint != args.fingerprint:
                raise
            store.approve_failover(args.id, args.fingerprint)
    elif command == "revoke":
        store.revoke(args.id)
    elif command == "simulate-dispatch":
        from .simulation import simulate_dispatch
        if not args.simulation:
            raise ValueError("This command requires --simulation")
        print(json.dumps(simulate_dispatch(store, config, args.id).__dict__, indent=2))
    elif command == "supervised-launch":
        from .supervised import launch_once
        if args.simulation:
            raise ValueError("Supervised launch uses the verified live subscription profile")
        print(json.dumps(launch_once(store, config, args.id, args.action, args.fingerprint, args.run_id,
                                     args.failover_fingerprint), indent=2))
    elif command == "checkpoint":
        if args.commit and not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", args.commit):
            raise ValueError("Record a full Git commit hash")
        note = args.resume_note_file.read_text(encoding="utf-8-sig") if args.resume_note_file else None
        fingerprint = store.checkpoint(args.id, args.state, args.session, args.dispatch, args.run_id, args.path,
                                       args.branch, args.commit, args.exit_confirmed, note)
        if fingerprint:
            print(f"{args.id} replacement approval fingerprint {fingerprint}")
    elif command == "mode":
        store.set("mode", args.mode)
    elif command in ("pause", "unpause"):
        store.set("paused", command == "pause")
    elif command == "events":
        print(json.dumps(store.events(25), indent=2))
    elif command == "status":
        quotas = store.quotas()
        print(json.dumps({"dry_run": True, "simulation": args.simulation,
                          "mode": store.get("mode", MODES[0]), "paused": store.get("paused", False),
                          "telemetry": {p: freshness(quotas.get(p), time.time(), config.freshness)
                                        for p in ("codex", "claude")},
                          "tasks": [{k: v for k, v in row.items() if k not in ("spec", "resume_note")}
                                    for row in store.tasks()]}, indent=2))
    elif command == "plan":
        output_plans(store, config, args.simulation)
    elif command == "report":
        if args.publishable and args.ollama:
            raise ValueError("Ollama advice is local-only. Request a deterministic publishable report")
        plan = sanitized_plan(config, store.tasks(), dispatch_plans(store, config, args.simulation))
        print(plan)
        if not args.publishable:
            private_summary = "\n".join(quota_lines(config, store.quotas(), time.time(), store.calibration()))
            print(private_summary)
            if args.ollama:
                print(local_interpretation(plan + "\n" + private_summary)
                      or "Local model unavailable. Use the deterministic plan above.")
    elif command == "record-consumption":
        task = next((row for row in store.tasks() if row["id"] == args.id and row["state"] == "done"), None)
        if not task:
            raise ValueError("A completed task is required for account evidence import")
        store.record_consumption(args.cohort, task, consumption_snapshot(args.before, task["provider"]),
                                 consumption_snapshot(args.after, task["provider"]), args.single_route)
    return 0


def main():
    try:
        return run(parse_args())
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, sqlite3.Error) as exc:
        # Subprocess errors can include command output. Print only our category for them.
        detail = str(exc) if isinstance(exc, ValueError) else type(exc).__name__
        print(f"engineering control: {detail}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
