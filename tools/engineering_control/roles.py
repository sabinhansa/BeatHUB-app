"""Exclusive management-role ownership with fenced epochs, and context-driven rotation.

A role (for example the Technical Lead) has at most one holder. Every hand-over increments an epoch, and
that epoch is the fencing token: a stale holder cannot pass the guard after a successor has been adopted.
Rotation moves through ``active -> rotating -> handoff_ready -> vacant -> active`` (epoch + 1). Each step
needs deterministic evidence. The live launch of a successor is deliberately unavailable until a transport
is separately approved, so only simulation state can reserve, submit and adopt one.
"""

from dataclasses import asdict, dataclass
import hashlib
import json
from pathlib import Path
import re
import subprocess
import time

from .adapters import normalized_path
from .scheduler import freshness
from .telemetry import effective_percent, read_context


HOLDING = ("active", "rotating", "handoff_ready")
QUIESCENT = frozenset({"done"})
LEASE_SECONDS = 45
ROLE_LIVE = object()  # held only by the supervised successor transport
COMMIT = re.compile(r"[a-f0-9]{40}|[a-f0-9]{64}")


@dataclass(frozen=True)
class Rotation:
    action: str  # none, warn, rotate or hold
    detail: str
    reason: str = None
    successor: dict = None


@dataclass(frozen=True)
class HandoffEvidence:
    head: str
    clean: bool
    changed: float  # committer time of the newest commit touching docs/HANDOFF.md


@dataclass(frozen=True)
class SuccessorReceipt:
    session: str
    path: str
    branch: str
    commit: str
    provider: str
    model: str
    effort: str


@dataclass(frozen=True)
class RoleLease:
    id: str
    marker: str
    role: str
    epoch: int
    route: dict
    commit: str
    brief: str


def _known(config, role):
    if role not in config.management.roles:
        raise ValueError("Unknown management role")


def _row(db, role):
    db.execute("INSERT OR IGNORE INTO management_roles(role) VALUES (?)", (role,))
    return dict(db.execute("SELECT * FROM management_roles WHERE role=?", (role,)).fetchone())


def _session(value):
    return (value or "").removeprefix("orca_session_id:")


def _scope(store, authority=None):
    if store.directory.name != "simulation" and authority is not ROLE_LIVE:
        raise ValueError("Live management successor launch requires the supervised transport")


def quiescent(inventory, row):
    """The previous holder is no longer working. Fencing, not this check, stops a woken holder from acting."""
    if not inventory or not inventory.available:
        return False
    path = normalized_path(row["path"]) if row["path"] else None
    seen = [agent for session, agent in inventory.agents.items()
            if session == _session(row["session"]) or (path and agent["path"] == path)]
    return all(agent["state"] in QUIESCENT for agent in seen)


def snapshot(store):
    with store.connect() as db:
        return {row["role"]: dict(row) for row in db.execute("SELECT * FROM management_roles")}


def claim(store, config, role, *, session, provider, model, effort, path, branch, expect_epoch, now=None,
          inventory=None, handoff_commit=None, acknowledge_unclean=False):
    """Claim a vacant role. Compare-and-swap on the epoch makes concurrent claims exclusive."""
    _known(config, role)
    session = _session(session)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        row = _row(db, role)
        if row["state"] != "vacant" or row["epoch"] != expect_epoch:
            raise ValueError(f"{role} is {row['state']} at epoch {row['epoch']}; claim refused")
        if db.execute("SELECT 1 FROM role_launches WHERE role=? AND state NOT IN ('settled','released')", (role,)).fetchone():
            raise ValueError("A successor launch is open for this role; adopt it instead")
        if row["epoch"] and handoff_commit != row["handoff_commit"]:
            raise ValueError("A claim after a hand-over must name the recorded handoff commit")
        if row["unclean"] and not acknowledge_unclean:
            raise ValueError("The previous holder ended without a verified handoff; acknowledge to claim")
        if db.execute("SELECT 1 FROM management_roles WHERE session=? AND role!=? AND state IN (?,?,?)",
                      (session, role, *HOLDING)).fetchone():
            raise ValueError("This session already holds another management role")
        if inventory is not None and (not inventory.available
                                      or inventory.agents.get(session, {}).get("path") != normalized_path(path)):
            raise ValueError("Orca cannot prove this session is running in the claimed worktree")
        db.execute("""UPDATE management_roles SET epoch=epoch+1, state='active', provider=?, model=?, effort=?,
                      session=?, path=?, branch=?, claimed=?, renewed=?, expires=?, reason=NULL, started=NULL,
                      handoff_commit=NULL, unclean=0, successor=NULL, successor_approved=NULL WHERE role=?""",
                   (provider, model, effort, session, path, branch, now, now, now + config.management.lease_seconds, role))
        store._event(db, "role", f"{role}: claimed at epoch {row['epoch'] + 1}")
        return row["epoch"] + 1


def renew(store, config, role, session, epoch, now=None):
    _known(config, role)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        row = _row(db, role)
        if row["state"] not in HOLDING or row["epoch"] != epoch or row["session"] != _session(session):
            raise ValueError(f"Fenced: {role} is not held by this session at epoch {epoch}")
        db.execute("UPDATE management_roles SET renewed=?, expires=? WHERE role=?",
                   (now, now + config.management.lease_seconds, role))


def require_owner(store, role, epoch):
    """Guard for mutating commands. A registry with no holder imposes nothing, so existing use is unchanged."""
    with store.connect() as db:
        row = db.execute("SELECT state, epoch FROM management_roles WHERE role=?", (role,)).fetchone()
    if row and row["state"] in HOLDING and row["epoch"] != epoch:
        raise ValueError(f"Fenced: {role} is held at epoch {row['epoch']}; supply the current --epoch")
    if row and row["state"] in HOLDING and epoch is None:
        raise ValueError(f"Fenced: {role} has an active holder; supply --epoch")


def record_context(store, session, used, source, now=None):
    """Attach a context-utilization reading to the role this session currently holds."""
    if type(used) not in (int, float) or not 0 <= used <= 100:
        return False
    now = time.time() if now is None else now
    with store.connect() as db:
        row = db.execute("SELECT role, epoch FROM management_roles WHERE session=? AND state IN (?,?,?)",
                         (_session(session), *HOLDING)).fetchone()
        if not row:
            return False
        db.execute("INSERT OR REPLACE INTO context_observations VALUES (?,?,?,?,?,?)",
                   (row["role"], row["epoch"], _session(session), now, used, source))
        db.execute("DELETE FROM context_observations WHERE observed < ?", (now - 86400,))
    return True


def latest_context(store, role, epoch):
    with store.connect() as db:
        row = db.execute("SELECT * FROM context_observations WHERE role=? AND epoch=? ORDER BY observed DESC LIMIT 1",
                         (role, epoch)).fetchone()
    return dict(row) if row else None


def admissible(config, route, quotas, now):
    """Management work may use the coordination reserve down to the floor, never below it."""
    policy = config.management
    source = quotas.get(route["provider"])
    if freshness(source, now, config.freshness) != "fresh":
        return False
    cost = route["estimate"] * (1 + config.prediction_margin / 100)
    return all(100 - policy.floor - window["used"] >= cost for window in source["current"].values())


def choose_successor(config, row, reason, quotas, now):
    policy = config.management
    order = list(policy.preference)
    if reason == "quota":
        order = [name for name in order if name != row["provider"]]
    elif row["provider"] in order:
        order.remove(row["provider"])
        order.insert(0, row["provider"])
    for provider in order:
        if provider in policy.routes and admissible(config, route := asdict(policy.routes[provider]), quotas, now):
            return route
    return None


def count_milestones(path, since):
    """Handoff checkpoint commits made in the holder's worktree since it claimed the role."""
    out = subprocess.run(["git", "-C", path, "log", f"--since=@{int(since)}", "--format=%H", "--", "docs/HANDOFF.md"],
                         capture_output=True, encoding="utf-8", check=True, timeout=5).stdout
    return len(out.split())


def evaluate_rotation(config, row, observation, quotas, now, milestones=None):
    """Decide whether the holder should hand over. Missing evidence never triggers a rotation."""
    policy = config.management
    if row["state"] != "active":
        return Rotation("none", row["state"])
    reasons = []
    fresh = bool(observation and now - observation["observed"] <= policy.context_freshness)
    if fresh:
        if observation["used"] >= policy.rotate:
            reasons.append(("context", f"context {observation['used']:g}% reached {policy.rotate:g}%"))
        elif observation["used"] >= policy.warn:
            return Rotation("warn", f"context {observation['used']:g}% passed {policy.warn:g}%", "context")
    source = quotas.get(row["provider"])
    if freshness(source, now, config.freshness) == "fresh" and any(
            100 - policy.floor - window["used"] < policy.handoff_cost for window in source["current"].values()):
        reasons.append(("quota", f"{row['provider']} allowance cannot cover a handoff above the floor"))
    if not fresh and not reasons:
        # No native reading: fall back to milestones, which need no telemetry.
        if milestones is not None and milestones >= policy.milestone_checkpoints:
            reasons.append(("milestone", f"{milestones} handoff checkpoints since the role was claimed"))
        elif row["claimed"] and now - row["claimed"] >= policy.max_session_seconds:
            reasons.append(("milestone", "session reached its maximum age without a context reading"))
    if not reasons:
        if row["expires"] is not None and now > row["expires"]:
            return Rotation("warn", "holder lease expired; confirm the holder is alive", "lease")
        return Rotation("none", "within limits")
    reason, detail = next(((name, text) for name, text in reasons if name == "quota"), reasons[0])
    successor = choose_successor(config, row, reason, quotas, now)
    if not successor:
        return Rotation("hold", f"{detail}; no provider can admit a successor above the floor", reason)
    return Rotation("rotate", detail, reason, successor)


def successor_fingerprint(config, row):
    payload = [config.repo, config.profile, row["role"], row["epoch"], row["handoff_commit"],
               json.loads(row["successor"]) if row["successor"] else None, row["reason"], row["unclean"]]
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def begin_rotation(store, config, role, epoch, reason, successor, now=None):
    _known(config, role)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        row = _row(db, role)
        if row["state"] != "active" or row["epoch"] != epoch:
            return False
        db.execute("UPDATE management_roles SET state='rotating', reason=?, started=?, successor=?, "
                   "handoff_commit=NULL, successor_approved=NULL WHERE role=?", (reason, now, json.dumps(successor), role))
        store._event(db, "role", f"{role}: rotation started ({reason}); successor {successor['provider']}/{successor['model']}")
        return True


def collect_handoff_evidence(path):
    def git(*args):
        return subprocess.run(["git", "-C", path, *args], capture_output=True, encoding="utf-8", check=True,
                              timeout=5).stdout.strip()
    stamp = git("log", "-1", "--format=%ct", "--", "docs/HANDOFF.md")
    return HandoffEvidence(git("rev-parse", "HEAD"), not git("status", "--porcelain=v1", "--untracked-files=all"),
                           float(stamp) if stamp else 0.0)


def record_handoff(store, config, role, epoch, commit, evidence, now=None):
    """Accept a handoff only when the committed checkpoint is clean, current and written after rotation began."""
    _known(config, role)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = _row(db, role)
        if row["state"] != "rotating" or row["epoch"] != epoch:
            raise ValueError("Handoff needs a rotating role at the current epoch")
        if (not COMMIT.fullmatch(commit or "") or evidence.head != commit or not evidence.clean
                or evidence.changed < int(row["started"])):
            raise ValueError("Handoff must be a clean commit that updates docs/HANDOFF.md after rotation began")
        db.execute("UPDATE management_roles SET state='handoff_ready', handoff_commit=? WHERE role=?", (commit, role))
        store._event(db, "role", f"{role}: handoff recorded at {commit[:12]}")


def recover_handoff(store, config, role, epoch, evidence, now=None):
    """The holder stopped without writing a new handoff. Recover its last clean commit and mark the exit unclean."""
    _known(config, role)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        row = _row(db, role)
        if row["state"] != "rotating" or row["epoch"] != epoch or now - row["started"] < config.management.handoff_timeout:
            raise ValueError("Recovery needs a rotation that outlasted the handoff timeout")
        if not COMMIT.fullmatch(evidence.head or "") or not evidence.clean:
            raise ValueError("The holder's worktree has uncommitted work; an operator must resolve it")
        db.execute("UPDATE management_roles SET state='handoff_ready', handoff_commit=?, unclean=1 WHERE role=?",
                   (evidence.head, role))
        store._event(db, "role", f"{role}: handoff recovered from the last clean commit {evidence.head[:12]}")


def confirm_exit(store, config, role, epoch, inventory, now=None, *, unclean_commit=None):
    """Vacate after the holder is quiescent. The unclean path needs an expired lease and an operator commit."""
    _known(config, role)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        row = _row(db, role)
        if row["epoch"] != epoch or row["state"] not in HOLDING:
            raise ValueError("Exit confirmation needs a holder at the current epoch")
        if not quiescent(inventory, row):
            raise ValueError("The previous holder is still working or Orca inventory is unavailable")
        if row["state"] == "handoff_ready":
            db.execute("UPDATE management_roles SET state='vacant' WHERE role=?", (role,))
        elif unclean_commit and COMMIT.fullmatch(unclean_commit) and row["expires"] is not None and now > row["expires"]:
            db.execute("UPDATE management_roles SET state='vacant', unclean=1, handoff_commit=?, reason=COALESCE(reason,'lease') WHERE role=?", (unclean_commit, role))
        else:
            raise ValueError("Vacating needs a recorded handoff, or an expired lease with an operator-supplied commit")
        store._event(db, "role", f"{role}: previous holder confirmed quiescent")


def plan_successor(store, config, role, now=None):
    """Re-select the successor route while it is unapproved. A changed route invalidates any approval."""
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        row = _row(db, role)
        if row["state"] not in ("rotating", "handoff_ready", "vacant") or db.execute(
                "SELECT 1 FROM role_launches WHERE role=? AND state NOT IN ('settled','released')", (role,)).fetchone():
            return None
        quotas = store.quotas(db)
        route = choose_successor(config, row, row["reason"] or "context", quotas, now)
        if route and json.dumps(route) != row["successor"]:
            db.execute("UPDATE management_roles SET successor=?, successor_approved=NULL WHERE role=?", (json.dumps(route), role))
            store._event(db, "role", f"{role}: successor route changed to {route['provider']}/{route['model']}")
        return route


def approve_successor(store, config, role, fingerprint):
    _known(config, role)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = _row(db, role)
        if row["state"] not in ("handoff_ready", "vacant") or not row["successor"] or not row["handoff_commit"]:
            raise ValueError("Successor approval needs a recorded handoff")
        if fingerprint != successor_fingerprint(config, row):
            raise ValueError("Role or approval fingerprint does not match")
        db.execute("UPDATE management_roles SET successor_approved=? WHERE role=?", (fingerprint, role))
        store._event(db, "approved", f"{role}: successor")


def _ready(db, store, config, role, inventory, now):
    row = _row(db, role)
    if row["state"] != "vacant" or not row["successor"] or not row["handoff_commit"]:
        raise ValueError("Successor launch needs a vacant role with a recorded handoff")
    if row["successor_approved"] != successor_fingerprint(config, row):
        raise ValueError("Human approval required for this successor")
    route = json.loads(row["successor"])
    if not admissible(config, route, store.quotas(db), now):
        raise ValueError("Successor admission failed; re-plan the route")
    if not quiescent(inventory, row):
        raise ValueError("The previous holder is still addressable or Orca inventory is unavailable")
    if any(agent["state"] != "done" for agent in role_agents(config, role, inventory).values()):
        raise ValueError("Another management session is working in this role's workspaces")
    return row, route


def role_agents(config, role, inventory):
    """Agents in this role's reusable workspaces, by session."""
    paths = {inventory.names.get(name.casefold()) for (name_role, _), name in config.management.workspaces.items()
             if name_role == role}
    return {session: agent for session, agent in inventory.agents.items() if agent["path"] in paths}


def reserve_successor(store, config, role, inventory, now=None, *, authority=None, confirmation=None, workspace=None):
    _known(config, role)
    _scope(store, authority)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        row, route = _ready(db, store, config, role, inventory, now)
        if authority is ROLE_LIVE and (confirmation != successor_fingerprint(config, row) or not workspace):
            raise ValueError("Supervised successor launch needs the exact approval fingerprint and a reusable workspace")
        attempt = db.execute("SELECT COUNT(*) FROM role_launches WHERE role=? AND epoch=?", (role, row["epoch"])).fetchone()[0]
        key = hashlib.sha256(json.dumps([config.repo, config.profile, role, row["epoch"], attempt,
                                         successor_fingerprint(config, row)]).encode()).hexdigest()
        marker = f"role-{role}-e{row['epoch'] + 1}-{key[:8]}"
        source = {"route": route, "commit": row["handoff_commit"], "previous": row["session"],
                  "fingerprint": successor_fingerprint(config, row), "workspace": workspace}
        db.execute("INSERT INTO role_launches VALUES (?,?,?,?,?,?,?,?,NULL)",
                   (key, role, row["epoch"], "reserved", now, now + LEASE_SECONDS, marker, json.dumps(source)))
        store._event(db, "role", f"{role}: successor lease reserved {key[:12]}")
    brief = (f"You are the successor {role} at epoch {row['epoch'] + 1}. Start from handoff commit "
             f"{row['handoff_commit']}. Read AGENTS.md and the handoff, reconcile live state, and continue. "
             "Do not act as this role until the controller adopts this session. Do not repeat completed work.\n")
    return RoleLease(key, marker, role, row["epoch"], route, row["handoff_commit"], brief)


def mark_successor_submitting(store, config, lease, inventory, now=None, *, authority=None):
    _scope(store, authority)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        launch = db.execute("SELECT * FROM role_launches WHERE id=? AND state='reserved'", (lease.id,)).fetchone()
        if not launch or launch["expires"] <= now or launch["marker"] != lease.marker:
            raise ValueError("Successor lease is expired or already used; reconcile it")
        _ready(db, store, config, lease.role, inventory, now)
        db.execute("UPDATE role_launches SET state='submitting' WHERE id=?", (lease.id,))


def mark_successor_uncertain(store, launch_id, *, authority=None):
    _scope(store, authority)
    with store.connect() as db:
        db.execute("UPDATE role_launches SET state='uncertain' WHERE id=? AND state='submitting'", (launch_id,))


def adopt_successor(store, config, launch_id, receipt, inventory=None, now=None, *, authority=None):
    """Adoption is the claim. The role changes hands in the same transaction that consumes the lease."""
    _scope(store, authority)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        launch = db.execute("SELECT * FROM role_launches WHERE id=?", (launch_id,)).fetchone()
        if not launch or launch["state"] not in ("submitting", "uncertain") or (launch["state"] == "uncertain" and not inventory):
            raise ValueError("Receipt does not match a submitted successor lease")
        source = json.loads(launch["source"])
        row = _row(db, launch["role"])
        route = source["route"]
        session = _session(receipt.session)
        if (row["state"] != "vacant" or row["epoch"] != launch["epoch"] or receipt.commit != source["commit"]
                or (receipt.provider, receipt.model, receipt.effort) != (route["provider"], route["model"], route["effort"])
                or launch["marker"] not in (Path(receipt.path).name, receipt.branch.rsplit("/", 1)[-1])
                or session == source["previous"] or not session
                or db.execute("SELECT 1 FROM management_roles WHERE session=? AND state IN (?,?,?)", (session, *HOLDING)).fetchone()):
            raise ValueError("Receipt conflicts with the reserved successor")
        if inventory and (not inventory.available or inventory.agents.get(session, {}).get("path") != normalized_path(receipt.path)):
            raise ValueError("Inventory cannot prove this receipt belongs to the reserved successor")
        db.execute("""UPDATE management_roles SET epoch=epoch+1, state='active', provider=?, model=?, effort=?, session=?,
                      path=?, branch=?, claimed=?, renewed=?, expires=?, reason=NULL, started=NULL, handoff_commit=NULL,
                      unclean=0, successor=NULL, successor_approved=NULL WHERE role=?""",
                   (receipt.provider, receipt.model, receipt.effort, session, receipt.path, receipt.branch, now, now,
                    now + config.management.lease_seconds, launch["role"]))
        db.execute("UPDATE role_launches SET state='settled', receipt=? WHERE id=?",
                   (json.dumps(asdict(receipt), sort_keys=True), launch_id))
        store._event(db, "role", f"{launch['role']}: successor adopted at epoch {row['epoch'] + 1}")


def release_unsubmitted_successor(store, launch_id, inventory, now=None, *, authority=None):
    _scope(store, authority)
    with store.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        now = time.time() if now is None else now
        launch = db.execute("SELECT * FROM role_launches WHERE id=?", (launch_id,)).fetchone()
        if (not launch or launch["state"] != "reserved" or launch["expires"] > now or not inventory.available
                or any(launch["marker"] == Path(path).name for path in inventory.worktrees)):
            raise ValueError("Successor outcome needs positive reconciliation")
        db.execute("UPDATE role_launches SET state='released' WHERE id=?", (launch_id,))


def observe_context(store, config, row, now, reader):
    """Record the holder's native context reading, converted to the percent scale the thresholds use."""
    reading = reader(row["provider"], row["path"]) if row["path"] else None
    percent = effective_percent(config.management, reading)
    if percent is not None and now - reading.observed <= config.management.context_freshness:
        record_context(store, row["session"], percent, reading.source, reading.observed)


def management_tick(store, config, inventory, now=None, collect=collect_handoff_evidence, reader=read_context,
                    milestones=count_milestones):
    """Advance deterministic, read-only rotation steps. It never launches a successor."""
    now = time.time() if now is None else now
    report = {}
    with store.connect() as db:
        quotas = store.quotas(db)
    for role, row in snapshot(store).items():
        if role not in config.management.roles or (row["epoch"] == 0 and row["state"] == "vacant"):
            continue
        state = row["state"]
        duplicates = [session for session, agent in role_agents(config, role, inventory).items()
                      if session != row["session"] and agent["state"] != "done" and state != "vacant"]
        if duplicates:
            report[role] = Rotation("duplicate", f"{len(duplicates)} other management session(s) working in this role's workspaces")
            if store.get(f"duplicate:{role}") != duplicates:
                store.set(f"duplicate:{role}", duplicates)
                store.note("role", f"{role}: duplicate management session detected")
            continue
        if state == "active":
            observe_context(store, config, row, now, reader)
            observation = latest_context(store, role, row["epoch"])
            count = None
            if not (observation and now - observation["observed"] <= config.management.context_freshness):
                try:
                    count = milestones(row["path"], row["claimed"])
                except (OSError, subprocess.SubprocessError, ValueError, TypeError):
                    count = None
            decision = evaluate_rotation(config, row, observation, quotas, now, count)
            if decision.action == "rotate" and begin_rotation(store, config, role, row["epoch"], decision.reason,
                                                               decision.successor, now):
                decision = Rotation("rotating", decision.detail, decision.reason, decision.successor)
        elif state == "rotating":
            decision = Rotation("rotating", "awaiting committed handoff")
            try:
                record_handoff(store, config, role, row["epoch"], (evidence := collect(row["path"])).head, evidence, now)
                decision = Rotation("handoff_ready", "handoff verified")
            except (OSError, subprocess.SubprocessError, ValueError):
                if quiescent(inventory, row) and now - row["started"] >= config.management.handoff_timeout:
                    try:
                        recover_handoff(store, config, role, row["epoch"], collect(row["path"]), now)
                        decision = Rotation("handoff_ready", "handoff recovered from the last clean commit")
                    except (OSError, subprocess.SubprocessError, ValueError) as exc:
                        decision = Rotation("hold", str(exc))
        elif state == "handoff_ready":
            try:
                confirm_exit(store, config, role, row["epoch"], inventory, now)
                decision = Rotation("vacant", "previous holder quiescent; successor awaits approval")
            except ValueError:
                decision = Rotation("handoff_ready", "awaiting previous holder exit")
        else:
            decision = Rotation(state, "successor awaits approval or launch")
        if row["state"] in ("rotating", "handoff_ready", "vacant") or decision.action == "rotating":
            plan_successor(store, config, role, now)
        report[role] = decision
    return report
