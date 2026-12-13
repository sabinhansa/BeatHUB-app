"""Deterministic admission, quota forecasts and side-effect-free launch planning."""

from dataclasses import asdict, dataclass
from pathlib import Path

from .adapters import normalized_path, worker_arguments
from .config import PROVIDERS
from .consumption import predicted
from .failover import Block, alternate, degraded, failover_fingerprint, outage_age


@dataclass(frozen=True)
class Decision:
    action: str
    detail: str
    arguments: tuple = ()
    route: dict = None  # alternate route when admitted through failover
    fingerprint: str = None  # failover approval fingerprint
    advisory: str = ""  # dry-run explanation that never changes admission


def freshness(source, now, max_age):
    if not source or not source["available"] or not source["current"]:
        return "unavailable"
    current = source["current"].values()
    if any(row is None for row in current):
        return "unavailable"
    if not {300, 10080} <= {row["minutes"] for row in current}:
        return "unavailable"
    if any(row["observed"] > now + 5 or now - row["observed"] > max_age or row["resets"] <= now
           for row in current):
        return "stale"
    return "fresh"


def headroom(source, reserve):
    return min(100 - reserve - row["used"] for row in source["current"].values())


def forecast(row, history, target, now):
    """Forecast only within the current reset epoch. Returns seconds, rate/hour, confidence."""
    series = [sample for sample in reversed(history) if abs(sample["resets"] - row["resets"]) < 1
              and sample["observed"] <= row["observed"]]
    if row["used"] >= target:
        return 0, None, "observed"
    if len(series) < 3 or series[-1]["observed"] - series[0]["observed"] < 120:
        return None, None, "insufficient samples"
    if any(new["used"] < old["used"] for old, new in zip(series, series[1:])):
        return None, None, "non-monotonic usage"
    seconds = series[-1]["observed"] - series[0]["observed"]
    rate = (series[-1]["used"] - series[0]["used"]) / seconds
    if rate <= 0:
        return None, None, "change below reporting resolution"
    eta = max(0, row["observed"] + (target - row["used"]) / rate - now)
    if now + eta >= row["resets"]:
        return None, rate * 3600, "reset expected first"
    return eta, rate * 3600, "trend only"


def recovery(task, inventory):
    if not inventory.available:
        return Decision("hold", "Orca and Git inventory unavailable")
    if not inventory.scheduling_clear:
        return Decision("hold", "native automation state must be reconciled")
    if task.get("execution_state") and not closed_running_lease(task, inventory):
        return Decision("hold", "existing worker lease requires reconciliation")
    state = task["state"]
    if state == "queued":
        if task["session"] or task["dispatch"] or task["path"]:
            return Decision("hold", "queued task has a previous dispatch or worktree")
        marker = f"control-{task['id']}"
        if any(name == marker or name.startswith(marker + "-") for path, row in inventory.worktrees.items()
               for name in (Path(path).name, row.get("branch", "").rsplit("/", 1)[-1])):
            return Decision("hold", "matching worker worktree needs reconciliation")
        return None
    if state in {"uncertain", "starting"}:
        return Decision("hold", "launch outcome needs reconciliation")
    if state == "running":
        return Decision("hold", "existing worker recorded; reconcile before retrying")
    if not all(task[key] for key in ("path", "branch", "commit_hash")):
        return Decision("hold", "recovery checkpoint or inventory incomplete")
    path = normalized_path(task["path"])
    tree = inventory.worktrees.get(path)
    if not tree or tree.get("HEAD") != task["commit_hash"] or tree.get("branch") != f"refs/heads/{task['branch']}":
        return Decision("hold", "checkpoint branch or commit differs from Git")
    session = (task["session"] or "").removeprefix("orca_session_id:")
    if session in inventory.agents or any(agent["path"] == path for agent in inventory.agents.values()):
        return Decision("hold", "previous session remains addressable; same-session resume is disabled")
    if not task["exit_confirmed"] or task["dispatch"] not in inventory.closed_dispatches:
        return Decision("hold", "previous worker exit needs exact Orca proof and a quiet mailbox")
    if path not in inventory.clean_paths:
        return Decision("hold", "checkpoint worktree must be clean and committed")
    if not task.get("resume_note") or not task.get("resume_approval") or task["resume_approval"] != task["resume_fingerprint"]:
        return Decision("hold", "replacement checkpoint requires human approval")
    return Decision("would restore", "closed worker and approved committed checkpoint")


def closed_running_lease(task, inventory):
    return (task.get("execution_state") == "started" and task["state"] in ("interrupted", "failed")
            and task["dispatch"] in inventory.closed_dispatches)


def evaluate(config, tasks, quotas, inventory, mode, paused, now, state_directory, calibration=None):
    """The only path that emits worker plans. Plans are never executed by this service."""
    by_id = {task["id"]: task for task in tasks}
    result = {}
    calibration = calibration or {}
    windows = {provider: [row for row in quotas.get(provider, {}).get("current", {}).values() if row]
               for provider in PROVIDERS}
    reserved = {provider: {row["name"]: 0.0 for row in windows[provider]} for provider in PROVIDERS}
    occupied = 0
    for task in tasks:
        if task["state"] in ("starting", "running", "uncertain") or (task.get("execution_state")
                                                                     and not closed_running_lease(task, inventory)):
            occupied += 1
            provider = task["provider"]
            for row in windows[provider]:
                reserved[provider][row["name"]] += predicted(task, row, calibration, config.prediction_margin)
    statuses = {provider: freshness(quotas.get(provider), now, config.freshness) for provider in PROVIDERS}

    policy = config.failover

    def admit(candidate, required, reserve):
        """Return (Block or None, per-window predicted cost) for one candidate route."""
        name_provider = candidate["provider"]
        costs = {row["name"]: predicted(candidate, row, calibration, config.prediction_margin)
                 for row in windows[name_provider]}
        for name in required:
            if statuses[name] != "fresh":
                return Block(f"{name} telemetry {statuses[name]}", "telemetry", name, None,
                             outage_age(quotas.get(name), statuses[name], now)), costs
            candidate_cost = max(costs.values(), default=candidate["estimate"] * (1 + config.prediction_margin / 100))
            blocking = [row for row in windows[name]
                        if round(100 - reserve - row["used"] - reserved[name][row["name"]], 6)
                        < (costs[row["name"]] if name == name_provider else candidate_cost)]
            if blocking:
                return Block(f"{name} allowance or reserve limits admission", "allowance", name,
                             max(row["resets"] for row in blocking) - now), costs
        return None, costs

    for task in tasks:
        ident, provider = task["id"], task["provider"]
        if task["state"] == "done":
            continue
        if paused:
            result[ident] = Decision("hold", "scheduler paused")
        elif not task["approved"] or task["approved"] != task["digest"] or task["base_ref"] != config.base_ref:
            result[ident] = Decision("hold", "human approval required for this brief and route")
        elif any(by_id[dep]["state"] != "done" for dep in task["dependencies"]):
            result[ident] = Decision("hold", "dependencies pending")
        elif (checkpoint := recovery(task, inventory)) and checkpoint.action == "hold":
            result[ident] = checkpoint
        else:
            required = PROVIDERS if mode == "synchronized" or checkpoint else (provider,)
            block, costs = admit(task, required, config.reserve)
            limit, effective, route, how, original = config.max_workers, task, None, "", block
            if block and policy.routes:
                if block.provider != provider and degraded(block, policy):
                    # A degraded peer cannot also be required. Use the stricter failover reserve and cap instead.
                    block, costs = admit(task, (provider,), policy.reserve)
                    limit, how = min(limit, policy.max_workers), f"peer {original.provider} degraded; "
                if block and block.provider == provider and degraded(block, policy) and (alt := alternate(policy, config.routes, task)):
                    effective, why = task | asdict(alt), block.detail.split(" ", 1)[1]
                    block, costs = admit(effective, (alt.provider,), policy.reserve)
                    limit, route, how = min(config.max_workers, policy.max_workers), alt, f"{provider} {why}; "
                if block is None and not policy.enabled:
                    result[ident] = Decision("hold", original.detail, advisory=f"failover disabled; {how}would use "
                                             + (f"{route.provider}/{route.model} {route.effort}" if route
                                                else "the stricter failover reserve"))
                    continue
            if block:
                waiting = (policy.routes and block is original and block.kind == "allowance"
                           and block.resumes <= policy.min_wait)
                result[ident] = Decision("hold", (block if policy.enabled else original).detail,
                                         advisory=f"waiting: {block.provider} window resets in {int(block.resumes // 60)}m"
                                         if waiting else "")
                continue
            if occupied >= limit:
                result[ident] = Decision("hold", "concurrency limit")
                continue
            base = task["commit_hash"] if checkpoint else config.base_ref
            fingerprint = failover_fingerprint(config, task, route) if route else None
            if route and task["failover_approval"] != fingerprint:
                result[ident] = Decision("hold", f"failover to {route.provider}/{route.model} {route.effort} needs approval",
                                         route=asdict(route), fingerprint=fingerprint)
                continue
            if checkpoint:
                brief_path = state_directory / "briefs" / f"{ident}-replacement.md"
                action, detail = checkpoint.action, checkpoint.detail
            else:
                brief_path = state_directory / "briefs" / f"{ident}.md"
                action, detail = "would launch", f"{provider}/{task['model']} {task['effort']}"
            if route:
                detail = f"failover {effective['provider']}/{effective['model']} {effective['effort']}: {how}(configured {detail})"
            elif how:
                detail = how + detail
            result[ident] = Decision(action, detail, worker_arguments(effective, base, brief_path),
                                     asdict(route) if route else None, fingerprint)
            for name, cost in costs.items():
                reserved[effective["provider"]][name] += cost
            occupied += 1
    return result
