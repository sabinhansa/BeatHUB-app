"""Native, read-only context telemetry for management sessions.

Both CLIs already record per-call token usage next to the session, so nothing here needs a status-line wrapper,
a model call or a network request. Claude Code writes ``~/.claude/projects/<workspace>/<session>.jsonl`` and
Codex writes ``~/.codex/sessions/<date>/rollout-*.jsonl``. A workspace holds at most one management session
(exclusive roles), so the newest record in a workspace is the holder's. Reads are bounded to the file tail.
"""

from dataclasses import dataclass
from datetime import datetime
import json
import os
from pathlib import Path
import re

TAIL_BYTES = 768 * 1024
SCAN_FILES = 80


@dataclass(frozen=True)
class Reading:
    tokens: int  # tokens in the model's context at the last call
    window: int  # the model's context window if the record states it, else None
    model: str
    observed: float
    source: str  # "transcript" or "rollout"
    session: str


def _tail_lines(path, limit=TAIL_BYTES):
    size = path.stat().st_size
    with path.open("rb") as stream:
        stream.seek(max(0, size - limit))
        data = stream.read()
    lines = data.split(b"\n")
    return lines[1:] if size > limit else lines  # the first line of a mid-file read may be partial


def _stamp(value, fallback):
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except (AttributeError, ValueError):
        return fallback


def claude_project_directory(workspace, root=None):
    """Claude Code names a project folder after the workspace path with every other character replaced by `-`."""
    root = Path(root) if root else Path.home() / ".claude" / "projects"
    return root / re.sub(r"[^A-Za-z0-9]", "-", os.path.normpath(workspace))


def claude_context(workspace, root=None):
    folder = claude_project_directory(workspace, root)
    try:
        transcripts = sorted(folder.glob("*.jsonl"), key=lambda path: path.stat().st_mtime, reverse=True)
    except OSError:
        return None
    for transcript in transcripts[:3]:
        try:
            for raw in reversed(_tail_lines(transcript)):
                try:
                    record = json.loads(raw)
                except ValueError:
                    continue
                message = record.get("message") if isinstance(record, dict) else None
                usage = message.get("usage") if isinstance(message, dict) and message.get("role") == "assistant" else None
                if not isinstance(usage, dict):
                    continue
                parts = [usage.get(name) for name in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")]
                if any(type(part) is not int or part < 0 for part in parts if part is not None):
                    continue
                return Reading(sum(part or 0 for part in parts), None, str(message.get("model") or ""),
                               _stamp(record.get("timestamp"), transcript.stat().st_mtime), "transcript", transcript.stem)
        except OSError:
            continue
    return None


def codex_context(workspace, home=None):
    base = Path(home) if home else Path.home() / ".codex" / "sessions"
    wanted = os.path.normcase(os.path.normpath(workspace))
    try:
        rollouts = sorted(base.rglob("rollout-*.jsonl"), key=lambda path: path.stat().st_mtime, reverse=True)[:SCAN_FILES]
    except OSError:
        return None
    for rollout in rollouts:
        try:
            with rollout.open("rb") as stream:
                head = json.loads(stream.readline(1 << 20) or b"{}")
            payload = head.get("payload") or {}
            if head.get("type") != "session_meta" or os.path.normcase(os.path.normpath(str(payload.get("cwd", "")))) != wanted:
                continue
            for raw in reversed(_tail_lines(rollout)):
                try:
                    record = json.loads(raw)
                except ValueError:
                    continue
                event = record.get("payload") if isinstance(record, dict) else None
                info = event.get("info") if isinstance(event, dict) and event.get("type") == "token_count" else None
                last = info.get("last_token_usage") if isinstance(info, dict) else None
                if not isinstance(last, dict) or type(last.get("input_tokens")) is not int:
                    continue
                window = info.get("model_context_window")
                return Reading(last["input_tokens"], window if type(window) is int and window > 0 else None, "",
                               _stamp(record.get("timestamp"), rollout.stat().st_mtime), "rollout", str(payload.get("id", "")))
        except (OSError, ValueError):
            continue
    return None


def read_context(provider, workspace, claude_root=None, codex_home=None):
    return claude_context(workspace, claude_root) if provider == "claude" else (
        codex_context(workspace, codex_home) if provider == "codex" else None)


def effective_percent(policy, reading):
    """Map tokens to the percent scale the thresholds use. Absolute ceilings keep quality high on huge windows."""
    if reading is None:
        return None
    window = reading.window or policy.context_windows.get(reading.model)
    candidates = [100 * reading.tokens / window] if window else []
    if policy.rotate_tokens:
        candidates.append(policy.rotate * reading.tokens / policy.rotate_tokens)
    if policy.warn_tokens:
        candidates.append(policy.warn * reading.tokens / policy.warn_tokens)
    return min(100.0, max(candidates)) if candidates else None
