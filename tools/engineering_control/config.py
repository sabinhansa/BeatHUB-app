"""Project configuration; the controller itself has no repository-specific defaults."""

from dataclasses import dataclass, field
import hashlib
import os
from pathlib import Path
import re
import tomllib


PROVIDERS = ("codex", "claude")
ROLES = ("backend", "frontend", "qa")
MODES = ("synchronized", "independent")
OLLAMA_MODEL = "qwen3.5:9b"


@dataclass(frozen=True)
class Route:
    provider: str
    model: str
    effort: str
    estimate: float


@dataclass(frozen=True)
class FailoverPolicy:
    """Opt-in cross-provider failover. Alternates are explicit per route; absent routes never fail over."""
    enabled: bool = False
    reserve: float = 25
    max_workers: int = 1
    min_wait: int = 2700
    outage_grace: int = 900
    routes: dict = field(default_factory=dict)


@dataclass(frozen=True)
class ManagementPolicy:
    """Context rotation thresholds and successor routes for exclusive management roles."""
    roles: tuple = ("technical-lead", "project-manager", "resource-control")
    warn: float = 60
    rotate: float = 75
    context_freshness: int = 900
    floor: float = 5
    handoff_cost: float = 3
    lease_seconds: int = 1800
    preference: tuple = ("claude", "codex")
    routes: dict = field(default_factory=dict)
    rotate_tokens: int = 450000
    warn_tokens: int = 350000
    context_windows: dict = field(default_factory=dict)
    milestone_checkpoints: int = 3
    max_session_seconds: int = 21600
    handoff_timeout: int = 900
    workspaces: dict = field(default_factory=dict)  # (role, provider) -> Orca workspace display name


@dataclass(frozen=True)
class Config:
    repo: str
    profile: str
    base_ref: str
    reserve: float
    refresh: int
    freshness: int
    max_workers: int
    significant_change: float
    routes: dict
    prediction_margin: float = 30
    failover: FailoverPolicy = field(default_factory=FailoverPolicy)
    management: ManagementPolicy = field(default_factory=ManagementPolicy)

    @property
    def state_directory(self):
        root = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "state")
        key = hashlib.sha256(f"{self.repo.lower()}/{self.profile}".encode()).hexdigest()[:16]
        return root / "OrcaEngineeringControl" / key


def load_config(path):
    with open(path, "rb") as stream:
        raw = tomllib.load(stream)
    repo, profile, base = (raw["project"][key] for key in ("repo", "profile", "base_ref"))
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
        raise ValueError("project.repo must be an owner/repository slug")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/-]*", base) or ".." in base:
        raise ValueError("project.base_ref must be a Git ref")
    if not re.fullmatch(r"[A-Za-z0-9_-]+", profile):
        raise ValueError("project.profile must be a local account alias")
    policy = raw["policy"]
    reserve = float(policy["reserve_percent"])
    refresh, freshness, limit = (policy[k] for k in ("refresh_seconds", "freshness_seconds", "max_workers"))
    change = float(policy["significant_change_points"])
    margin = float(policy.get("prediction_margin_percent", 30))
    if not (0 < reserve < 100 and 0 <= margin <= 100 and 0 < change <= 100
            and 30 <= refresh <= 60 and freshness > refresh and 1 <= limit <= 2):
        raise ValueError("Invalid reserve, refresh, freshness, worker limit, or reporting threshold")
    routes = {}
    for role in ROLES:
        for complexity in ("low", "standard", "complex"):
            route = Route(**raw["routes"][role][complexity])
            expected = "claude" if role == "frontend" else "codex"
            if (route.provider != expected or route.effort not in ("low", "medium", "high")
                    or not re.fullmatch(r"[A-Za-z0-9._-]+", route.model)
                    or not 0 < route.estimate < 100 - reserve):
                raise ValueError(f"Invalid routing for {role}/{complexity}")
            routes[(role, complexity)] = route
    failover = _failover(raw.get("failover", {}), routes, reserve, refresh)
    management = _management(raw.get("management", {}))
    return Config(repo, profile, base, reserve, refresh, freshness, limit, change, routes, margin, failover, management)


def _route(raw, ceiling, label):
    route = Route(**raw)
    if (route.provider not in PROVIDERS or route.effort not in ("low", "medium", "high")
            or not re.fullmatch(r"[A-Za-z0-9._-]+", route.model) or not 0 < route.estimate < ceiling):
        raise ValueError(f"Invalid routing for {label}")
    return route


def _failover(raw, routes, reserve, refresh):
    if not raw:
        return FailoverPolicy()
    enabled = raw.get("enabled", False)
    spare, workers = float(raw.get("reserve_percent", 25)), raw.get("max_workers", 1)
    wait, grace = raw.get("min_wait_seconds", 2700), raw.get("outage_grace_seconds", 900)
    if (type(enabled) is not bool or not reserve < spare < 100 or workers not in (1, 2)
            or type(wait) is not int or wait < 0 or type(grace) is not int or grace < refresh):
        raise ValueError("Invalid failover policy")
    alternates = {}
    for role, tiers in raw.get("routes", {}).items():
        for complexity, entry in tiers.items():
            if (role, complexity) not in routes:
                raise ValueError(f"Failover names an unknown route {role}/{complexity}")
            route = _route(entry, 100 - spare, f"failover {role}/{complexity}")
            if route.provider == routes[(role, complexity)].provider:
                raise ValueError(f"Failover for {role}/{complexity} must change provider")
            alternates[(role, complexity)] = route
    return FailoverPolicy(enabled, spare, workers, wait, grace, alternates)


def _management(raw):
    if not raw:
        return ManagementPolicy()
    base = ManagementPolicy()
    roles = tuple(raw.get("roles", base.roles))
    values = {"warn": base.warn, "rotate": base.rotate, "context_freshness": base.context_freshness,
              "floor": base.floor, "handoff_cost": base.handoff_cost, "lease_seconds": base.lease_seconds} | {
        short: raw[long] for short, long in (("warn", "warn_percent"), ("rotate", "rotate_percent"),
                                              ("context_freshness", "context_freshness_seconds"),
                                              ("floor", "floor_percent"), ("handoff_cost", "handoff_cost_percent"),
                                              ("lease_seconds", "lease_seconds")) if long in raw}
    preference = tuple(raw.get("preference", base.preference))
    if (not roles or any(not re.fullmatch(r"[a-z][a-z0-9-]*", role) for role in roles)
            or not 0 < values["warn"] < values["rotate"] < 100 or values["context_freshness"] <= 0
            or not 0 <= values["floor"] < 50 or not 0 < values["handoff_cost"] < 50
            or values["lease_seconds"] <= 0 or not preference or set(preference) - set(PROVIDERS)):
        raise ValueError("Invalid management policy")
    routes = {name: _route(entry, 100 - values["floor"], f"management {name}")
              for name, entry in raw.get("routes", {}).items()}
    if any(name != route.provider for name, route in routes.items()) or set(preference) - set(routes):
        raise ValueError("Management routes must exist for every preferred provider")
    rotate_tokens, warn_tokens = raw.get("rotate_tokens", base.rotate_tokens), raw.get("warn_tokens", base.warn_tokens)
    milestones, session = raw.get("milestone_checkpoints", base.milestone_checkpoints), raw.get("max_session_seconds", base.max_session_seconds)
    timeout = raw.get("handoff_timeout_seconds", base.handoff_timeout)
    windows = dict(raw.get("context_windows", {}))
    if (any(type(value) is not int or value <= 0 for value in (rotate_tokens, warn_tokens, milestones, session, timeout))
            or warn_tokens >= rotate_tokens
            or any(not re.fullmatch(r"[A-Za-z0-9._-]+", name) or type(size) is not int or size <= 0 for name, size in windows.items())):
        raise ValueError("Invalid management telemetry thresholds")
    workspaces = {}
    for role, names in raw.get("workspaces", {}).items():
        for provider, name in names.items():
            if role not in roles or provider not in PROVIDERS or not isinstance(name, str) or not name.strip():
                raise ValueError("Invalid management workspace")
            workspaces[(role, provider)] = name
    return ManagementPolicy(roles, values["warn"], values["rotate"], values["context_freshness"],
                            values["floor"], values["handoff_cost"], values["lease_seconds"], preference, routes,
                            rotate_tokens, warn_tokens, windows, milestones, session, timeout, workspaces)
