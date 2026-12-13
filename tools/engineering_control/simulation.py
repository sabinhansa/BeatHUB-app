"""Exercise dispatch receipts and interrupted launches without invoking Orca workers."""

from dataclasses import asdict
import hashlib
from pathlib import Path

from .adapters import Inventory, normalized_path
from .execution import Receipt, adopt_receipt, mark_submitting, mark_uncertain, reserve
from .report import atomic_text


def synthetic_receipt(task, arguments):
    name = arguments[arguments.index("--name") + 1]
    base = arguments[arguments.index("--base-branch") + 1]
    commit = base if task.get("resume_note") else hashlib.sha1(task["digest"].encode()).hexdigest()
    return Receipt(f"sim-session-{name}", f"sim-dispatch-{name}", "sim-run", f"simulation/{name}",
                   f"simulation/{name}", commit)


def simulate_dispatch(store, config, ident, executor=synthetic_receipt, inventory=None):
    inventory = inventory or Inventory(True, {}, {})
    lease = reserve(store, config, ident, inventory)
    atomic_text(Path(lease.arguments[lease.arguments.index("--spec-file") + 1]), lease.brief)
    mark_submitting(store, config, lease, inventory)
    try:
        receipt = executor(lease.task, lease.arguments)
        adopt_receipt(store, lease.id, receipt)
    except Exception:
        mark_uncertain(store, lease.id)
        raise ValueError("Synthetic launch outcome uncertain; reconcile its checkpoint") from None
    return receipt


def synthetic_successor(lease, inventory_agents=None):
    from .roles import SuccessorReceipt
    route = lease.route
    return SuccessorReceipt(f"sim-successor-{lease.marker}", f"simulation/{lease.marker}", f"simulation/{lease.marker}",
                            lease.commit, route["provider"], route["model"], route["effort"])


def simulate_rotation(store, config, role, now=None, executor=synthetic_successor):
    """Drive one full hand-over with synthetic evidence. No Orca call, worktree or provider is touched."""
    import time
    from . import roles

    now = time.time() if now is None else now
    row = roles.snapshot(store).get(role)
    if not row or row["state"] != "active":
        raise ValueError("Simulation needs an active role holder; claim the role in simulation state first")
    quotas = store.quotas()
    successor = roles.choose_successor(config, row, "context", quotas, now)
    if not successor or not roles.begin_rotation(store, config, role, row["epoch"], "context", successor, now):
        raise ValueError("No provider can admit a successor, or the role is already rotating")
    commit = hashlib.sha1(f"{role}-{row['epoch']}-handoff".encode()).hexdigest()
    roles.record_handoff(store, config, role, row["epoch"], commit, roles.HandoffEvidence(commit, True, now + 1), now + 1)
    holder = {"path": normalized_path(row["path"]), "state": "done", "agentType": row["provider"]}
    inventory = Inventory(True, {}, {row["session"]: holder})
    roles.confirm_exit(store, config, role, row["epoch"], inventory, now + 2)
    fingerprint = roles.successor_fingerprint(config, roles.snapshot(store)[role])
    roles.approve_successor(store, config, role, fingerprint)
    lease = roles.reserve_successor(store, config, role, inventory, now + 3)
    roles.mark_successor_submitting(store, config, lease, inventory, now + 3)
    try:
        receipt = executor(lease)
        roles.adopt_successor(store, config, lease.id, receipt, now=now + 4)
    except Exception:
        roles.mark_successor_uncertain(store, lease.id)
        raise ValueError("Synthetic successor outcome uncertain; reconcile its lease") from None
    return {"role": role, "epoch": roles.snapshot(store)[role]["epoch"], "successor": asdict(receipt)}
