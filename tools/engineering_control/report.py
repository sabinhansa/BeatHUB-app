"""Private capacity summaries and a publishable plan without account telemetry."""

from datetime import datetime, timezone
import json
from pathlib import Path
import tempfile
from urllib.error import URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from .config import OLLAMA_MODEL, PROVIDERS
from .consumption import predicted
from .scheduler import forecast, freshness, headroom


def duration(seconds):
    if seconds is None:
        return "—"
    hours, remainder = divmod(max(0, int(seconds)), 3600)
    return f"{hours}h {remainder // 60:02}m" if hours else f"{remainder // 60}m"


def quota_lines(config, quotas, now, calibration=None):
    lines = []
    for provider in PROVIDERS:
        source = quotas.get(provider)
        state = freshness(source, now, config.freshness)
        if state != "fresh":
            lines.append(f"{provider}: {state}; budget and capacity undetermined")
            continue
        room = max(0, headroom(source, config.reserve))
        role = "backend" if provider == "codex" else "frontend"
        route = config.routes[(role, "standard")]
        task = {"provider": provider, "role": role, "model": route.model, "effort": route.effort,
                "estimate": route.estimate}
        estimated_tasks = min(int(max(0, 100 - config.reserve - row["used"]) //
                                  predicted(task, row, calibration or {}, config.prediction_margin))
                              for row in source["current"].values())
        lines.append(f"{provider}: {room:.1f} percentage points after reserve; about {estimated_tasks} standard tasks before queued commitments")
        for name, row in source["current"].items():
            eta, rate, confidence = forecast(row, source["history"][name], 100, now)
            reset = datetime.fromtimestamp(row["resets"], timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
            trend = f"{rate:.2f} pp/h" if rate is not None else "unknown rate"
            lines.append(f"  {name}: {row['used']:g}% used, reset {reset}, exhaustion {duration(eta)} ({trend}; {confidence})")
    return lines


def sanitized_plan(config, tasks, decisions):
    lines = ["# Engineering resource plan", "", "Read this plan before allocating milestone or daily work.",
             "Use the local dashboard for verified provider budgets, estimated capacity and reset windows.",
             "", "## Allocation", "", f"- Reserve {config.reserve:g}% of each window for coordination, integration and recovery.",
             f"- Add a {config.prediction_margin:g}% margin to predictions. Unchanged readings are below resolution.",
             f"- Start with at most {config.max_workers} concurrent workers after approvals and quota checks.",
             "- Prioritize dependency-clearing work. Defer work with incomplete approvals, dependencies or admission checks.",
             "- Treat capacity estimates as planning aids. Confidence depends on the amount and consistency of same-window history.",
             f"- Provider failover is {'enabled' if config.failover.enabled else 'disabled'}. When enabled it applies only to opted-in routes,"
             f" needs its own approval, keeps a {config.failover.reserve:g}% reserve and limits work to {config.failover.max_workers}.",
             f"- Management roles rotate at {config.management.rotate:g}% context or when allowance cannot cover a handoff,"
             f" and may use the coordination reserve down to {config.management.floor:g}%.",
             "", "## Standard routes", ""]
    for role in ("backend", "frontend", "qa"):
        route = config.routes[(role, "standard")]
        lines.append(f"- {role.title()} uses `{route.model}` at `{route.effort}` effort.")
    lines.extend(["", "## Queue recommendations", ""])
    for task in tasks:
        decision = decisions.get(task["id"])
        if decision and decision.action.startswith("would"):
            lines.append(f"- Prioritize issue #{task['issue']} ({task['role']}) when authorized.")
    if lines[-1] == "":
        lines.append("- Confirm priorities and prerequisites in the local queue before allocating implementation work.")
    return "\n".join(lines) + "\n"


def atomic_text(path, text):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as out:
        temporary = Path(out.name)
        out.write(text)
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def refresh_plan(store, config, tasks, decisions, quotas, now):
    day = datetime.fromtimestamp(now, timezone.utc).date().isoformat()
    previous = store.get("report_snapshot", {})
    mark = {}
    for name in PROVIDERS:
        source = quotas.get(name)
        mark[name] = {"status": freshness(source, now, config.freshness), "windows": {}}
        if mark[name]["status"] == "fresh":
            mark[name]["windows"] = {key: [row["used"], row["resets"]] for key, row in source["current"].items()}
    choices = {ident: decision.action for ident, decision in decisions.items()}
    calibration = store.calibration()
    policy = [config.reserve, config.prediction_margin, config.max_workers,
              [[list(key), value] for key, value in sorted(calibration.items())]]
    old_mark = previous.get("mark", {})
    changed = previous.get("day") != day or previous.get("choices") != choices or previous.get("policy") != policy
    for provider, current in mark.items():
        prior = old_mark.get(provider, {})
        history = prior.get("windows", {})
        windows = current["windows"]
        changed |= prior.get("status") != current["status"] or set(windows) != set(history)
        changed |= any(history[key][1] != value[1] or abs(history[key][0] - value[0]) >= config.significant_change
                       for key, value in windows.items() if key in history)
    if changed or not (store.directory / "resource-plan.md").is_file():
        atomic_text(store.directory / "resource-plan.md", sanitized_plan(config, tasks, decisions))
        atomic_text(store.directory / "resource-plan-private.txt",
                    "\n".join(quota_lines(config, quotas, now, calibration)) + "\n")
        store.set("report_snapshot", {"day": day, "mark": mark, "choices": choices, "policy": policy})


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def local_interpretation(summary):
    """Use an existing loopback Ollama instance and an installed local model only."""
    opener = build_opener(ProxyHandler({}), NoRedirect())
    root = "http://127.0.0.1:11434"
    try:
        with opener.open(root + "/api/tags", timeout=4) as response:
            models = json.load(response)["models"]
        if not any(row.get("name") == OLLAMA_MODEL and row.get("size", 0) > 0 for row in models):
            return None
        request = Request(root + "/api/generate", headers={"Content-Type": "application/json"}, data=json.dumps({
            "model": OLLAMA_MODEL, "stream": False, "think": False, "keep_alive": 0,
            "prompt": "Suggest three concise engineering resource allocation improvements. "
                      "Use only this local capacity summary. Advice cannot change admission.\n\n" + summary[:2200],
            "options": {"temperature": 0, "num_ctx": 1024, "num_predict": 160},
        }).encode())
        with opener.open(request, timeout=90) as response:
            output = json.load(response)
        if output.get("model") == OLLAMA_MODEL and isinstance(output.get("response"), str):
            return output["response"].strip() or None
    except (URLError, OSError, ValueError, KeyError, AttributeError, TypeError):
        pass
    return None
