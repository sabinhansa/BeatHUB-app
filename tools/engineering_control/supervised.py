"""One foreground submit. The dashboard has no worker transport."""

from dataclasses import asdict
import json
from pathlib import Path
import re
import subprocess

from .adapters import CodexClient, collect_quotas, inspect_worktrees, no_paid_credentials, orca_executable
from .execution import Receipt, _SUPERVISED, adopt_receipt, mark_submitting, mark_uncertain, reserve
from .report import atomic_text


def git_read(*args):
    return subprocess.run(["git", *args], capture_output=True, encoding="utf-8", check=True, timeout=5).stdout.strip()


def verified_launch_commit(config, task, action):
    remote = git_read("remote", "get-url", "origin")
    match = re.fullmatch(r"(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)"
                         r"([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+?)(?:\.git)?/?", remote, flags=re.IGNORECASE)
    if not match or match[1].casefold() != config.repo.casefold():
        raise ValueError("Current checkout origin does not match the configured GitHub repository")
    base = task["commit_hash"] if action == "replace" else config.base_ref
    if not base:
        raise ValueError("No Git commit recorded for the replacement")
    return git_read("rev-parse", "--verify", base + "^{commit}")


def parse_start_reply(packet, lease, expected_run, base_commit):
    result = packet.get("result", {})
    expected = {"agent": lease.task["provider"], "model": lease.task["model"], "effort": lease.task["effort"]}
    if (packet.get("ok") is not True or result.get("state") != "ready" or result.get("turnStart") != "observed"
            or result.get("launch", {}).get("effective") != expected or result.get("runId") != expected_run):
        raise ValueError("The Orca receipt did not confirm the expected launch and effective settings")
    effects = result.get("effects", [])
    worktree, = [record for record in effects if record.get("kind") == "worktree" and record.get("action") == "created_child"]
    agent, = [record for record in effects if record.get("kind") == "terminal" and record.get("role") == "agent"]
    _, delimiter, path = worktree["id"].partition("::")
    if not delimiter or Path(path).name != lease.marker:
        raise ValueError("The receipt worktree does not match the reserved marker")
    branch = git_read("-C", path, "branch", "--show-current")
    commit = git_read("-C", path, "rev-parse", "HEAD")
    if commit != base_commit:
        raise ValueError("The new worktree does not match the reserved Git base")
    return Receipt(agent["sessionId"], result["dispatchId"], result["runId"], path, branch, commit)


def submit_leased(store, config, lease, run_id, executable):
    inventory = inspect_worktrees([lease.task])
    mark_submitting(store, config, lease, inventory, authority=_SUPERVISED)
    base_commit = lease.arguments[lease.arguments.index("--base-branch") + 1]
    try:
        result = subprocess.run([executable, *lease.arguments, "--run", run_id, "--timeout-ms", "35000"],
                                capture_output=True, encoding="utf-8", timeout=50)
        # Store the private receipt before interpreting it. A lost or mismatched response does not permit a retry.
        atomic_text(store.directory / "receipts" / f"{lease.id}.json", result.stdout)
        if result.returncode:
            raise ValueError("Orca reported a nonzero worker-start result")
        receipt = parse_start_reply(json.loads(result.stdout), lease, run_id, base_commit)
        adopt_receipt(store, lease.id, receipt, authority=_SUPERVISED)
    except Exception as exc:
        mark_uncertain(store, lease.id, authority=_SUPERVISED)
        raise ValueError(f"Orca submission needs positive reconciliation for lease {lease.id}: {exc}") from None
    return {"lease": lease.id, "marker": lease.marker, "effective": {key: lease.task[key] for key in ("provider", "model", "effort")},
            "receipt": asdict(receipt)}


def launch_once(store, config, ident, action, fingerprint, run_id, failover_fingerprint=None):
    if store.directory.resolve() != config.state_directory.resolve() or not no_paid_credentials():
        raise ValueError("Supervision requires the configured local subscription profile")
    executable = orca_executable()
    if not executable or not re.fullmatch(r"run_[a-f0-9]+", run_id):
        raise ValueError("A local Orca executable and a known Run ID are required")
    task = next((row for row in store.tasks() if row["id"] == ident), None)
    if not task:
        raise ValueError("Unknown task")
    base_commit = verified_launch_commit(config, task, action)
    client = CodexClient()
    try:
        collect_quotas(store, client)
    finally:
        client.close()
    tasks = store.tasks()
    inventory = inspect_worktrees(tasks)
    lease = reserve(store, config, ident, inventory, authority=_SUPERVISED, confirmation=(action, fingerprint),
                    launch_commit=base_commit, failover_confirmation=failover_fingerprint)
    atomic_text(Path(lease.arguments[lease.arguments.index("--spec-file") + 1]), lease.brief)
    return submit_leased(store, config, lease, run_id, executable)
