"""One-shot, supervised launch of a management successor with supported Orca commands.

The sequence reuses the controller's lease discipline: the approval fingerprint is repeated by the operator,
admission and the previous holder's exit are re-proved, and one single-use lease is consumed. An existing
workspace is reused when it is clean and quiet, so no infrastructure is created. The new session is identified
from Orca's own inventory by the lease marker in its first prompt, never from the launch reply alone. Anything
ambiguous leaves the lease fenced for `reconcile_successor`.
"""

from dataclasses import asdict
import json
from pathlib import Path
import re
import subprocess
import time

from .adapters import CodexClient, collect_quotas, inspect_worktrees, no_paid_credentials, normalized_path, orca_executable
from .report import atomic_text
from .roles import (HOLDING, ROLE_LIVE, SuccessorReceipt, adopt_successor, mark_successor_submitting,
                    mark_successor_uncertain, reserve_successor, snapshot, successor_fingerprint)


def git(path, *args):
    return subprocess.run(["git", "-C", path, *args], capture_output=True, encoding="utf-8", check=True,
                          timeout=10).stdout.strip()


def reusable_workspace(store, config, role, row, route, inventory, run_git=git):
    """A workspace is reusable when it is registered, clean, quiet, holds the handoff commit and belongs to no other role."""
    home = config.management.workspaces.get((role, route["provider"]))
    candidates = [inventory.names.get(home.casefold()) if home else None, normalized_path(row["path"])]
    others = {normalized_path(other["path"]) for name, other in snapshot(store).items()
              if name != role and other["state"] in HOLDING and other["path"]}
    for path in dict.fromkeys(item for item in candidates if item):
        tree = inventory.worktrees.get(path)
        if not tree or path in others or any(agent["path"] == path and agent["state"] != "done"
                                              for agent in inventory.agents.values()):
            continue
        original = tree["worktree"]
        try:
            if run_git(original, "status", "--porcelain=v1", "--untracked-files=all"):
                continue
            run_git(original, "cat-file", "-e", row["handoff_commit"] + "^{commit}")
        except (OSError, subprocess.SubprocessError):
            continue
        return original
    raise ValueError("No clean, quiet workspace can be reused for the successor")


def successor_prompt(lease, row):
    text = (f"You are the successor {lease.role} at epoch {row['epoch'] + 1}, marker {lease.marker}. Read CLAUDE.md or AGENTS.md "
            f"and docs/HANDOFF.md, confirm git HEAD is {lease.commit}, reconcile live Git, GitHub and Orca state, and "
            "continue from the first unfinished item without repeating completed work. The controller adopts this session "
            "automatically; until role status shows your session as active, do not run guarded controller commands. "
            "Use the epoch from role status for guarded commands afterwards. Do not use native wakeups or scheduled prompts.")
    return re.sub(r"[^A-Za-z0-9 .,:;/_()'-]", " ", text)


def settings_stated(reply, route):
    """Return True/False when the reply states effective settings, or None when it does not."""
    def find(node):
        if isinstance(node, dict):
            if "model" in node and "effort" in node:
                yield node
            for value in node.values():
                yield from find(value)
        elif isinstance(node, list):
            for value in node:
                yield from find(value)
    found = list(find(reply))
    if not found:
        return None
    return all(item["model"] == route["model"] and item["effort"] == route["effort"] for item in found)


def discover(store, route, workspace, previous, marker, inventory_reader=inspect_worktrees, sleep=time.sleep, attempts=20):
    """Find the new session by its marker, and read its branch and commit from Git."""
    path = normalized_path(workspace)
    for _ in range(attempts):
        inventory = inventory_reader(store.tasks())
        found = [session for session, agent in inventory.agents.items()
                 if agent["path"] == path and session != previous and marker in agent.get("prompt", "")
                 and agent["agentType"] == route["provider"]]
        if len(found) == 1:
            return found[0], inventory
        sleep(1.5)
    raise ValueError("Orca inventory did not show exactly one new session carrying the lease marker")


def _adopt(store, config, launch_id, source, workspace, marker, session, inventory):
    route = source["route"]
    receipt = SuccessorReceipt(session, workspace, git(workspace, "branch", "--show-current"), git(workspace, "rev-parse", "HEAD"),
                               route["provider"], route["model"], route["effort"])
    adopt_successor(store, config, launch_id, receipt, inventory, authority=ROLE_LIVE)
    return asdict(receipt)


def launch_successor(store, config, role, fingerprint, *, run=subprocess.run, run_git=git, discoverer=discover):
    if store.directory.resolve() != config.state_directory.resolve() or not no_paid_credentials():
        raise ValueError("Supervision requires the configured local subscription profile")
    executable = orca_executable()
    if not executable:
        raise ValueError("A local Orca executable is required")
    client = CodexClient()
    try:
        collect_quotas(store, client)
    finally:
        client.close()
    inventory = inspect_worktrees(store.tasks())
    row = snapshot(store).get(role)
    if not row or row["state"] != "vacant" or not row["successor"]:
        raise ValueError("Successor launch needs a vacant role with a planned successor")
    route = json.loads(row["successor"])
    workspace = reusable_workspace(store, config, role, row, route, inventory, run_git)
    lease = reserve_successor(store, config, role, inventory, authority=ROLE_LIVE, confirmation=fingerprint, workspace=workspace)
    source = {"route": route}
    # Prepare the reused workspace on its own marker branch at the handoff commit. The old branch stays untouched.
    run_git(workspace, "switch", "-c", lease.marker, lease.commit)
    mark_successor_submitting(store, config, lease, inspect_worktrees(store.tasks()), authority=ROLE_LIVE)
    arguments = [executable, "agent", "launch", "--agent", route["provider"], "--worktree", f"path:{workspace}",
                 "--model", route["model"], "--effort", route["effort"], "--surface", "terminal",
                 "--prompt", successor_prompt(lease, row), "--json"]
    try:
        result = run(arguments, capture_output=True, encoding="utf-8", timeout=60)
        # Keep the raw reply privately before interpreting it. A lost reply never permits a second launch.
        atomic_text(store.directory / "receipts" / f"role-{lease.id}.json", result.stdout)
        if result.returncode:
            raise ValueError("Orca reported a nonzero launch result")
        reply = json.loads(result.stdout)
        if reply.get("ok") is not True:
            raise ValueError("Orca did not confirm the launch")
        if settings_stated(reply, route) is not True:
            raise ValueError("The launch reply did not confirm the effective model and effort")
        session, fresh = discoverer(store, route, workspace, row["session"], lease.marker)
        return _adopt(store, config, lease.id, source, workspace, lease.marker, session, fresh)
    except Exception as exc:
        mark_successor_uncertain(store, lease.id, authority=ROLE_LIVE)
        raise ValueError(f"Successor launch needs positive reconciliation for lease {lease.id[:12]}: {exc}") from None


def reconcile_successor(store, config, role, *, accept_unverified_settings=False, discoverer=discover, run_git=git):
    """Adopt an uncertain launch only when inventory proves exactly one marked session. Settings need explicit acceptance."""
    with store.connect() as db:
        launch = db.execute("SELECT * FROM role_launches WHERE role=? AND state='uncertain'", (role,)).fetchone()
    if not launch:
        raise ValueError("No uncertain successor launch to reconcile")
    source = json.loads(launch["source"])
    if not accept_unverified_settings:
        raise ValueError("Confirm the launched model and effort in Orca, then pass --accept-unverified-settings")
    session, fresh = discoverer(store, source["route"], source["workspace"], source["previous"], launch["marker"])
    return _adopt(store, config, launch["id"], source, source["workspace"], launch["marker"], session, fresh)
