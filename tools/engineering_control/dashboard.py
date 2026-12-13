"""Foreground Rich dashboard and metadata-only monitoring loop."""

from contextlib import contextmanager
import os
import sqlite3
import threading
import time

from rich.console import Console, Group
from rich.live import Live
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

from .adapters import CodexClient, collect_quotas, inspect_worktrees
from .config import MODES, PROVIDERS
from .report import duration, refresh_plan
from .roles import management_tick
from .scheduler import evaluate, forecast, freshness, headroom


@contextmanager
def monitor_lock(path):
    with path.open("a+b") as lock:
        lock.seek(0, os.SEEK_END)
        if not lock.tell():
            lock.write(b"0")
            lock.flush()
        lock.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise ValueError("Another dashboard is monitoring this profile") from exc
        yield  # The OS releases the lease when the handle closes or the process exits.


def display_history(rows):
    levels = "▁▂▃▄▅▆▇█"
    return "".join(levels[min(7, int(row["used"] / 12.5))] for row in reversed(rows[:15])) or "—"


def bar(used):
    filled = min(12, int(used * 12 // 100))
    style = "red" if used >= 85 else "yellow" if used >= 65 else "green"
    return Text.assemble(("━" * filled, style), ("─" * (12 - filled), "dim"), f" {used:g}%")


def render(config, snapshot, mode, paused, now, show_events, status_lines=()):
    quotas, tasks, decisions, agents, events, metrics = snapshot
    table = Table(expand=True, header_style="bold cyan")
    for column in ("Provider / window", "Used", "Trend", "Reset", "Est. exhausted", "Telemetry / rate"):
        table.add_column(column)
    recommendation = []
    for provider in PROVIDERS:
        source = quotas.get(provider)
        state = freshness(source, now, config.freshness)
        room = headroom(source, config.reserve) if state == "fresh" else None
        if room is None:
            recommendation.append(f"{provider}: verify quota before allocation")
        elif room <= 0:
            recommendation.append(f"{provider}: defer implementation, preserve reserve")
        else:
            recommendation.append(f"{provider}: {room:.1f} pp after reserve")
        current = source["current"] if source else {}
        history = source["history"] if source else {}
        for name in sorted(set(current) | set(history)) or ["—"]:
            samples = history.get(name, [])
            row = current.get(name) or (samples[0] if samples else None)
            if not row:
                table.add_row(f"{provider} / {name}", "—", "—", "—", "—", state)
                continue
            age = max(0, int(now - row["observed"]))
            label = {300: "5h", 10080: "weekly"}.get(row["minutes"], f"{row['minutes']}m")
            eta, rate, confidence = forecast(row, samples, 100, now) if state == "fresh" else (None, None, state)
            rate_text = f" / {rate:.1f} pp/h" if rate is not None else ""
            table.add_row(f"{provider} / {label} ({name})", bar(row["used"]), Text(display_history(samples)),
                          duration(row["resets"] - now) if state == "fresh" else "—", duration(eta),
                          f"{state} {age}s{rate_text}\n{confidence}")

    queue = Table(title="GitHub task queue", expand=True, header_style="bold cyan")
    for column in ("Task", "Dependency", "Model / effort", "Decision"):
        queue.add_column(column)
    for task in tasks[:7]:
        item = decisions.get(task["id"])
        queue.add_row(task["id"], ", ".join(task["dependencies"]) or "—", f"{task['model']} / {task['effort']}",
                      Text(f"{item.action} · {item.detail}" if item else task["state"]))
    if not tasks:
        queue.add_row("No tasks queued", "—", "—", "—")
    if len(tasks) > 7:
        queue.add_row(f"{len(tasks) - 7} more tasks", "—", "—", "Use status")

    agent_lines = []
    for session, agent in list(agents.items())[:4]:
        tracked = next((task for task in tasks if (task["session"] or "").removeprefix("orca_session_id:") == session), None)
        model = f"{tracked['model']} / {tracked['effort']}" if tracked else "model/effort unreported"
        agent_lines.append(f"{agent['agentType']} · {agent['state']} · {model}")
    latest_tokens = []
    for metric in metrics[:2]:
        counts = [metric[key] if metric[key] is not None else "—" for key in ("input_tokens", "output_tokens", "cached_tokens")]
        latest_tokens.append(f"{metric['provider']}: {counts[0]} input / {counts[1]} output / {counts[2]} cached")
    agents_panel = Panel(Text("\n".join(agent_lines + latest_tokens) or "No agents or token samples reported"),
                         title="Agents and latest token samples")
    event_panel = Panel(Text("\n".join(f"{r['category']} · {r['detail']}" for r in events[:5]) or "No recent events"),
                        title="Recent events")
    controls = "P pause/resume   M change mode   E toggle events   Q stop monitor" if os.name == "nt" else "Use pause, mode, events; Ctrl+C stops the monitor"
    header = Text(f"{config.repo}  |  DRY RUN  |  {mode}  |  {'PAUSED' if paused else 'monitoring'}\n{controls}",
                  style="bold cyan")
    items = [header, table, Text("   ˚   ".join(recommendation)), queue, agents_panel]
    if status_lines:
        items.append(Panel(Text("\n".join(status_lines)), title="Failover and management roles"))
    if show_events:
        items.append(event_panel)
    return Group(*items)


def status_summary(config, decisions, rotations):
    lines = [f"Failover: {'enabled' if config.failover.enabled else 'disabled (advisory only)'}"
             f" · reserve {config.failover.reserve:g}% · cap {config.failover.max_workers}"]
    for ident, item in decisions.items():
        if item.fingerprint or item.advisory:
            lines.append(f"  {ident}: {item.action} · {item.detail}" + (f" · {item.advisory}" if item.advisory else ""))
    lines += [f"Role {role}: {item.action} · {item.detail}" for role, item in rotations.items()]
    return lines


def simulation_samples(store, now):
    for provider in PROVIDERS:
        used = 56 if provider == "codex" else 82
        store.record_source(provider, [("5h", now, used, 300, now + 3600),
                                       ("weekly", now, 32, 10080, now + 86400)], "synthetic fixture")


def monitoring(store, config, stop, simulation, results):
    codex = CodexClient()
    try:
        while not stop.is_set():
            now = time.time()
            tasks = store.tasks()
            if simulation:
                from .adapters import Inventory
                simulation_samples(store, now)
                inventory = Inventory(True, {}, {})
            else:
                collect_quotas(store, codex)
                inventory = inspect_worktrees(tasks)
            now = time.time()
            quotas = store.quotas()
            decisions = evaluate(config, tasks, quotas, inventory, store.get("mode", MODES[0]),
                                 store.get("paused", False), now, store.directory, store.calibration())
            store.save_decisions(decisions)
            try:
                # Read-only evidence and SQLite state changes only. Launching a successor stays a separate approved act.
                rotations = management_tick(store, config, inventory, now)
            except (OSError, ValueError, sqlite3.Error):
                rotations = {}
                store.note("role", "Management tick failed; check role state")
            refresh_plan(store, config, tasks, decisions, quotas, now)
            results[0] = (quotas, tasks, decisions, inventory.agents, store.events(), store.recent_metrics())
            results[1] = status_summary(config, decisions, rotations)
            elapsed = 0
            while not stop.wait(1):
                elapsed += 1
                if elapsed >= config.refresh or (elapsed >= 10 and codex.rate_update.is_set()):
                    break
    except (OSError, ValueError) as exc:
        store.note("monitor", f"Stopped after {type(exc).__name__}; check local state access")
        raise
    finally:
        codex.close()


def dashboard(store, config, simulation=False):
    local_console = Console()
    with monitor_lock(store.directory / "monitor.lock"):
        stop = threading.Event()
        results = [({}, [], {}, {}, [], []), []]
        worker = threading.Thread(target=monitoring, args=(store, config, stop, simulation, results), daemon=True)
        show_events = False
        worker.start()
        try:
            with Live(console=local_console, screen=local_console.is_terminal, auto_refresh=False, vertical_overflow="crop") as live:
                while worker.is_alive():
                    mode, paused = store.get("mode", MODES[0]), store.get("paused", False)
                    live.update(render(config, results[0], mode, paused, time.time(), show_events, results[1]), refresh=True)
                    if os.name == "nt" and local_console.is_terminal:
                        import msvcrt
                        if msvcrt.kbhit():
                            key = msvcrt.getwch().lower()
                            if key == "q":
                                break
                            if key == "p":
                                store.set("paused", not paused)
                            if key == "m":
                                store.set("mode", MODES[1] if mode == MODES[0] else MODES[0])
                            if key == "e":
                                show_events = not show_events
                    time.sleep(0.4)
            if not worker.is_alive():
                raise ValueError("Monitoring stopped; inspect the recent events")
        except KeyboardInterrupt:
            pass
        finally:
            stop.set()
            worker.join(timeout=35)
