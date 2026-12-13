"""Deterministic cross-provider failover primitives. No I/O and no execution authority."""

from dataclasses import asdict, dataclass
import hashlib
import json


@dataclass(frozen=True)
class Block:
    """Why one provider cannot admit a task, with enough evidence to choose between waiting and failover."""
    detail: str
    kind: str  # "telemetry" or "allowance"
    provider: str
    resumes: float = None  # seconds until the blocking windows reset
    age: float = None  # seconds telemetry has been stale or unavailable


def outage_age(source, status, now):
    """Return how long a provider has had no usable telemetry, or None when that cannot be proved."""
    if status == "stale":
        observed = [row["observed"] for row in (source or {}).get("current", {}).values() if row]
        return now - max(observed) if observed else None
    since = (source or {}).get("outage_since")
    return now - since if status == "unavailable" and since else None


def degraded(block, policy):
    """True when waiting is worse than switching: a sustained outage or a reset far beyond the wait threshold."""
    if block.kind == "telemetry":
        return block.age is not None and block.age >= policy.outage_grace
    return block.resumes is not None and block.resumes > policy.min_wait


def alternate(policy, routes, task):
    """The configured alternate for the task's configured route, or None. Matching is exact, never inferred."""
    for (role, complexity), route in routes.items():
        primary = task["primary"]
        if (role == task["role"] and route.provider == primary["provider"] and route.model == primary["model"]
                and route.effort == primary["effort"]):
            return policy.routes.get((role, complexity))
    return None


def failover_fingerprint(config, task, route):
    """Binds one approval to the reviewed task, replacement checkpoint, original route and alternate route."""
    payload = [config.repo, config.profile, task["id"], task["digest"], task.get("resume_fingerprint"),
               task["primary"], asdict(route)]
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
