"""Single-use execution leases shared by simulation and one-shot supervision."""

from dataclasses import asdict, dataclass
import hashlib
import json
from pathlib import Path
import re
import time

from .adapters import normalized_path, worker_arguments
from .config import MODES
from .scheduler import evaluate


LEASE_SECONDS = 45
_SUPERVISED = object()


@dataclass(frozen=True)
class Receipt:
    session: str
    dispatch: str
    run: str
    path: str
    branch: str
    commit: str


@dataclass(frozen=True)
class Lease:
    id: str
    marker: str
    task: dict
    arguments: tuple
    brief: str


def _execution_scope(store, authority):
    if store.directory.name != "simulation" and authority is not _SUPERVISED:
        raise ValueError("Live execution requires the one-shot supervised entry point")


def reserve(store, config, ident, inventory, now=None, *, authority=None, confirmation=None, launch_commit=None,
            failover_confirmation=None):
    _execution_scope(store, authority)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        tasks = store.tasks(db)
        task = next((row for row in tasks if row["id"] == ident), None)
        if not task:
            raise ValueError("Unknown task")
        decisions = evaluate(config, tasks, store.quotas(db), inventory, store.get("mode", MODES[0], db),
                             store.get("paused", False, db), now, store.directory, store.calibration(db))
        decision = decisions.get(ident)
        if not decision or decision.action not in ("would launch", "would restore"):
            raise ValueError(decision.detail if decision else "Task already settled")
        replacing = decision.action == "would restore"
        route = decision.route
        if authority is _SUPERVISED and failover_confirmation != (decision.fingerprint if route else None):
            raise ValueError("Supervised failover needs the exact failover fingerprint, and only while it applies")
        if authority is _SUPERVISED:
            approved = task["resume_fingerprint"] if replacing else task["digest"]
            expected = "replace" if replacing else "start"
            if confirmation != (expected, approved) or store.get("mode", MODES[0], db) != "synchronized":
                raise ValueError("Supervised submission requires synchronized mode and the exact action and approval fingerprint")
            if (not re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}", launch_commit or "")
                    or (replacing and launch_commit != task["commit_hash"])):
                raise ValueError("Supervised submission needs a pinned Git commit matching its checkpoint")
        sequence = db.execute("SELECT COALESCE(MAX(sequence),0)+1 FROM execution_leases WHERE task=?", (ident,)).fetchone()[0]
        identity = [config.repo, config.profile, ident, task["digest"], sequence,
                    task["resume_fingerprint"] if replacing else None]
        if route:
            identity.append(decision.fingerprint)
        key = hashlib.sha256(json.dumps(identity).encode()).hexdigest()
        marker = f"control-{ident}-{key[:12]}"
        source = {name: task[name] for name in ("state", "session", "dispatch", "run", "path", "branch", "commit_hash",
                                               "resume_fingerprint", "resume_note")} if replacing else {"state": "queued"}
        if authority is _SUPERVISED:
            source["launch_commit"] = launch_commit
        if route:
            # The alternate route occupies its provider from reservation until the checkpoint settles.
            source |= {"route": route, "failover": decision.fingerprint}
            task = task | route
            db.execute("INSERT OR REPLACE INTO route_overrides VALUES (?,?,?,?,?,?)",
                       (ident, route["provider"], route["model"], route["effort"], route["estimate"], decision.fingerprint))
        action = "replace" if replacing else "start"
        if replacing:
            db.execute("UPDATE execution_leases SET state='settled' WHERE task=? AND state='started'", (ident,))
        db.execute("INSERT INTO execution_leases VALUES (?,?,?,?,?,?,?,?,?,NULL)",
                   (key, ident, sequence, "reserved", action, now, now + LEASE_SECONDS, marker, json.dumps(source)))
        db.execute("UPDATE tasks SET state='starting' WHERE id=?", (ident,))
        store._event(db, "lease", f"{ident}: reserved {key[:12]} ({action})")
    base = source.get("launch_commit") or (task["commit_hash"] if replacing else config.base_ref)
    brief_path = store.directory / "briefs" / f"{marker}.md"
    guard = ("A checkpoint ends this assignment. Save the committed state and remaining work, then settle. "
             "Leave later stages for the controller. Do not ask Orca to wake or continue this session.\n\n")
    if replacing:
        guard += (f"Replacement from committed checkpoint {base}. Verify that commit before starting. "
                  "Preserve completed work and execute only the remaining steps.\n\n"
                  f"Only these approved remaining steps apply:\n{task['resume_note']}\n\n"
                  "The original brief below is historical context. Skip its completed instructions.\n\n")
    return Lease(key, marker, task, worker_arguments(task, base, brief_path, marker), guard + task["spec"])


def mark_submitting(store, config, lease, inventory, now=None, *, authority=None):
    _execution_scope(store, authority)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        row = db.execute("SELECT * FROM execution_leases WHERE id=? AND state='reserved'", (lease.id,)).fetchone()
        if not row or row["expires"] <= now:
            raise ValueError("Execution lease is expired or already used; reconcile it")
        if authority is _SUPERVISED and store.get("mode", MODES[0], db) != "synchronized":
            raise ValueError("Supervised submission requires synchronized mode")
        tasks = store.tasks(db)
        task = next(task for task in tasks if task["id"] == row["task"])
        if (task["state"] != "starting" or task["digest"] != lease.task["digest"]
                or (row["action"] == "replace" and task["resume_fingerprint"] != lease.task["resume_fingerprint"])):
            raise ValueError("Admission changed before submission; reconcile the lease")
        source = json.loads(row["source"])
        base = source.get("launch_commit") or (source["commit_hash"] if row["action"] == "replace" else config.base_ref)
        brief = store.directory / "briefs" / f"{row['marker']}.md"
        if lease.marker != row["marker"] or lease.arguments != worker_arguments(task, base, brief, row["marker"]):
            raise ValueError("Submission arguments do not match the reserved lease")
        task["state"] = source["state"]
        task["execution_state"] = None
        task |= task["primary"]  # Admission is re-derived from the configured route, never from the reserved override.
        task["failover"] = None
        decision = evaluate(config, tasks, store.quotas(db), inventory, store.get("mode", MODES[0], db),
                            store.get("paused", False, db), now, store.directory, store.calibration(db))[task["id"]]
        expected = "would restore" if row["action"] == "replace" else "would launch"
        if decision.action != expected:
            raise ValueError(f"Admission changed before submission: {decision.detail}")
        if decision.route != source.get("route") or decision.fingerprint != source.get("failover"):
            raise ValueError("Failover admission changed before submission; reconcile the lease")
        db.execute("UPDATE execution_leases SET state='submitting' WHERE id=?", (lease.id,))


def mark_uncertain(store, lease_id, *, authority=None):
    _execution_scope(store, authority)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT task FROM execution_leases WHERE id=? AND state='submitting'", (lease_id,)).fetchone()
        if row:
            db.execute("UPDATE execution_leases SET state='uncertain' WHERE id=?", (lease_id,))
            db.execute("UPDATE tasks SET state='uncertain' WHERE id=?", (row["task"],))


def adopt_receipt(store, lease_id, receipt, inventory=None, *, authority=None):
    """Persist an exact receipt. Reconciliation also needs an independent inventory match."""
    _execution_scope(store, authority)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        lease = db.execute("SELECT * FROM execution_leases WHERE id=?", (lease_id,)).fetchone()
        if not lease:
            raise ValueError("Unknown execution lease")
        encoded = json.dumps(asdict(receipt), sort_keys=True)
        if lease["receipt"] == encoded and lease["state"] in ("started", "settled"):
            return
        if lease["state"] not in ("submitting", "uncertain") or (lease["state"] == "uncertain" and not inventory):
            raise ValueError("Receipt does not match a submitted lease")
        source = json.loads(lease["source"])
        if (not all(asdict(receipt).values()) or not re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}", receipt.commit)
                or Path(receipt.path).name != lease["marker"] or receipt.branch.rsplit("/", 1)[-1] != lease["marker"]
                or receipt.session == source.get("session") or receipt.dispatch == source.get("dispatch")
                or (lease["action"] == "replace" and receipt.commit != source["commit_hash"])):
            raise ValueError("Receipt conflicts with the reserved worktree or checkpoint")
        if inventory:
            path = normalized_path(receipt.path)
            tree = inventory.worktrees.get(path, {})
            agent = inventory.agents.get(receipt.session, {})
            if (not inventory.available or tree.get("HEAD") != receipt.commit
                    or tree.get("branch") != f"refs/heads/{receipt.branch}" or agent.get("path") != path
                    or agent.get("dispatch") != receipt.dispatch):
                raise ValueError("Inventory cannot prove this receipt belongs to the reserved worker")
        db.execute("UPDATE execution_leases SET state='started',receipt=? WHERE id=?", (encoded, lease_id))
        db.execute("UPDATE tasks SET state='running' WHERE id=?", (lease["task"],))
        db.execute("INSERT OR REPLACE INTO checkpoints VALUES (?,?,?,?,?,?,?,0)",
                   (lease["task"], receipt.session, receipt.dispatch, receipt.run, receipt.path, receipt.branch, receipt.commit))
        db.execute("DELETE FROM recovery_specs WHERE task=?", (lease["task"],))
        store._event(db, "lease", f"{lease['task']}: adopted {lease_id[:12]}")


def release_unsubmitted(store, lease_id, inventory, now=None, *, authority=None):
    """Only a never-submitted expired reservation can use negative inventory evidence."""
    _execution_scope(store, authority)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        lease = db.execute("SELECT * FROM execution_leases WHERE id=?", (lease_id,)).fetchone()
        if (not lease or lease["state"] != "reserved" or lease["expires"] > now or not inventory.available
                or not inventory.scheduling_clear):
            raise ValueError("Execution outcome needs positive reconciliation")
        if any(lease["marker"] in (Path(path).name, row.get("branch", "").rsplit("/", 1)[-1])
               for path, row in inventory.worktrees.items()):
            raise ValueError("Matching worktree needs positive reconciliation")
        db.execute("UPDATE execution_leases SET state='released' WHERE id=?", (lease_id,))
        db.execute("DELETE FROM route_overrides WHERE task=?", (lease["task"],))
        db.execute("UPDATE tasks SET state=? WHERE id=?", (json.loads(lease["source"])["state"], lease["task"]))
        store._event(db, "lease", f"{lease['task']}: unsubmitted lease released after reconciliation")
