"""Read-only provider and Orca adapters. The worker command is emitted as a plan."""

from collections import deque
from dataclasses import dataclass
import json
import math
import os
from pathlib import Path
from queue import Empty, Full, Queue
import shutil
import subprocess
import threading
import time


def orca_executable():
    return os.environ.get("ORCA_CLI_COMMAND") or shutil.which("orca.exe") or shutil.which("orca")


def run_json(argv, timeout=8):
    result = subprocess.run(argv, capture_output=True, encoding="utf-8", timeout=timeout, check=True)
    return json.loads(result.stdout)


def orca_read(*args):
    executable = orca_executable()
    if not executable:
        raise ValueError("Orca CLI unavailable")
    # Account commands are host-local and their parser does not accept --environment.
    placement = () if args in (("account", "list"), ("automations", "list")) else ("--environment", "local")
    reply = run_json([executable, *args, *placement, "--json"])
    if reply.get("ok") is not True or not isinstance(reply.get("result"), dict):
        raise ValueError("Orca read unavailable")
    return reply["result"]


def no_paid_credentials():
    names = ("OPENAI_API_KEY", "CODEX_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN",
             "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY")
    return not any(os.environ.get(name) for name in names)


def window(name, observed, used, minutes, resets):
    values = (observed, used, minutes, resets)
    if any(type(value) not in (float, int) or not math.isfinite(value) for value in values):
        raise ValueError("A quota window returned incomplete or invalid values")
    if observed <= 0 or not 0 <= used <= 100 or int(minutes) != minutes or minutes <= 0 or resets <= 0:
        raise ValueError("A quota window returned an invalid range")
    return name, observed, used, int(minutes), resets


def codex_windows(result, observed):
    groups = result.get("rateLimitsByLimitId") or {"codex": result.get("rateLimits", {})}
    if "codex" not in groups:
        raise ValueError("Codex default quota is missing")
    windows = []
    for key, group in sorted(groups.items()):
        for slot in ("primary", "secondary"):
            if (entry := group.get(slot)) is not None:
                windows.append(window(f"{key}/{slot}", observed, entry.get("usedPercent"),
                                      entry.get("windowDurationMins"), entry.get("resetsAt")))
    expected = {300, 10080}
    if not expected <= {row[3] for row in windows if row[0].startswith("codex/")}:
        raise ValueError("Codex five-hour or weekly quota is missing")
    return windows


def subscription_accounts(result):
    quotas = result["rateLimits"]
    for name, tier in (("codex", "plus"), ("claude", "pro")):
        account = result.get(name, {})
        selected = account.get("activeAccountIdsByRuntime", {}).get("host") or account.get("activeAccountId")
        quota = quotas.get(name, {})
        if selected or quota.get("planType") != tier:
            raise ValueError("Expected host system Plus and Pro accounts")
        if name == "codex" and account.get("systemDefault", {}).get("authKind") != "oauth":
            raise ValueError("Orca Codex must use system OAuth")
        if name == "claude" and quota.get("usageMetadata", {}).get("authProvenance") != "system":
            raise ValueError("Orca Claude must use the host system subscription")
    if quotas["claude"].get("extraUsage") is not None:
        raise ValueError("Claude extra usage is present or its billing policy is ambiguous")
    return quotas


def claude_windows(snapshot):
    if snapshot.get("status") != "ok" or snapshot.get("error") or type(snapshot.get("updatedAt")) not in (float, int):
        raise ValueError("Orca Claude quota is unavailable")
    observed = snapshot["updatedAt"] / 1000
    windows = []
    for name, record in snapshot.items():
        if isinstance(record, dict) and (name in ("session", "weekly") or "usedPercent" in record):
            reset = record.get("resetsAt")
            windows.append(window(name, observed, record.get("usedPercent"), record.get("windowMinutes"),
                                  reset / 1000 if type(reset) in (int, float) else None))
    by_name = {row[0]: row[3] for row in windows}
    if by_name.get("session") != 300 or by_name.get("weekly") != 10080:
        raise ValueError("Claude five-hour or weekly quota is missing")
    return windows


class CodexClient:
    """An isolated stdio app-server connection with an exact read-only RPC surface."""

    def __init__(self):
        self.process = None
        self.messages = None
        self.notifications = deque(maxlen=256)
        self.counter = 0
        self.rate_update = threading.Event()

    def start(self):
        cli = shutil.which("codex.exe") or (shutil.which("codex") if os.name != "nt" else None)
        if cli:
            command = [cli]
        elif os.name == "nt" and (wrapper := shutil.which("codex.cmd")) and (node := shutil.which("node.exe")):
            entry = Path(wrapper).parent / "node_modules" / "@openai" / "codex" / "bin" / "codex.js"
            if not entry.is_file():
                raise ValueError("Codex npm entry point unavailable")
            command = [node, str(entry)]
        else:
            raise ValueError("Codex CLI unavailable")
        self.messages = Queue(maxsize=512)
        creation = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
        self.process = subprocess.Popen([*command, "app-server", "--listen", "stdio://"],
                                        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                        encoding="utf-8", creationflags=creation)
        threading.Thread(target=self._receive, args=(self.process.stdout, self.messages), daemon=True).start()
        self._request("initialize", {"clientInfo": {"name": "orca_engineering_control", "version": "0.1.0"}})
        self._send({"method": "initialized"})

    def _receive(self, stream, messages):
        try:
            for line in stream:
                packet = json.loads(line)
                if isinstance(packet, dict):
                    if packet.get("method") == "account/rateLimits/updated":
                        self.rate_update.set()
                    messages.put(packet, timeout=1)
        except (Full, OSError, ValueError):
            pass

    def _send(self, packet):
        self.process.stdin.write(json.dumps(packet) + "\n")
        self.process.stdin.flush()

    def _request(self, method, params=None):
        self.counter += 1
        packet = {"id": self.counter, "method": method}
        if params is not None:
            packet["params"] = params
        self._send(packet)
        expires = time.monotonic() + 7
        while (remaining := expires - time.monotonic()) > 0:
            try:
                reply = self.messages.get(timeout=remaining)
            except Empty:
                break
            if reply.get("id") == self.counter:
                if not isinstance(reply.get("result"), dict):
                    raise ValueError(f"Codex did not return {method}")
                return reply["result"]
            if reply.get("method") in ("account/rateLimits/updated", "thread/tokenUsage/updated"):
                self.notifications.append(reply)
        raise TimeoutError(f"Codex timed out on {method}")

    def collect(self, store):
        if not self.process or self.process.poll() is not None:
            self.close()
            self.start()
        account = self._request("account/read", {"refreshToken": False}).get("account") or {}
        if account.get("type") != "chatgpt" or account.get("planType") != "plus":
            raise ValueError("Codex app-server is outside the verified Plus account")
        # A complete read supersedes partial notifications at this polling tick.
        self.rate_update.clear()
        result = self._request("account/rateLimits/read")
        while self.notifications:
            packet = self.notifications.popleft()
            if packet["method"] == "thread/tokenUsage/updated":
                data = packet.get("params", {})
                usage = (data.get("tokenUsage") or {}).get("last") or {}
                if data.get("turnId"):
                    store.metric("codex", data.get("threadId"), data["turnId"], time.time(), None,
                                 [usage.get("inputTokens"), usage.get("outputTokens"), usage.get("cachedInputTokens"), None])
        return codex_windows(result, time.time())

    def close(self):
        if self.process:
            self.process.stdin.close()
            try:
                self.process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=2)
            self.process.stdout.close()
            self.process = None


def collect_quotas(store, codex):
    try:
        if not no_paid_credentials():
            raise ValueError("A paid API or alternate provider environment is present")
        accounts = subscription_accounts(orca_read("account", "list"))
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError):
        for name in ("codex", "claude"):
            store.record_source(name, [], "Orca account binding unavailable or outside subscription policy")
        return
    try:
        store.record_source("claude", claude_windows(accounts["claude"]), "Orca system account snapshot")
    except (ValueError, KeyError, TypeError):
        store.record_source("claude", [], "Claude quota missing or invalid")
    try:
        store.record_source("codex", codex.collect(store), "Codex app-server quota read")
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError):
        codex.close()
        store.record_source("codex", [], "Codex account or quota read unavailable")


def normalized_path(path):
    return os.path.normcase(os.path.normpath(path))


@dataclass(frozen=True)
class Inventory:
    available: bool
    worktrees: dict
    agents: dict
    closed_dispatches: frozenset = frozenset()
    clean_paths: frozenset = frozenset()
    scheduling_clear: bool = True
    names: dict = None  # casefolded Orca workspace display name -> normalized path

    def __post_init__(self):
        if self.names is None:
            object.__setattr__(self, "names", {})


def mailbox_is_quiet(result, limit=100):
    messages = result.get("messages")
    # A capped or malformed read cannot prove the run has no pending mail.
    return (isinstance(messages, list) and len(messages) < limit
            and all(isinstance(message, dict) and message.get("handled") is True for message in messages))


def inspect_worktrees(tasks=()):
    try:
        raw = subprocess.run(["git", "worktree", "list", "--porcelain", "-z"], capture_output=True,
                             encoding="utf-8", check=True, timeout=5).stdout
        worktrees = {}
        for block in raw.split("\x00\x00"):
            fields = dict(field.split(" ", 1) for field in block.split("\x00") if " " in field)
            if "worktree" in fields:
                worktrees[normalized_path(fields["worktree"])] = fields
        snapshot = orca_read("worktree", "ps")
        if snapshot.get("truncated") or snapshot.get("hostScope", {}).get("omittedHostIds"):
            return Inventory(False, worktrees, {})
        agents, names = {}, {}
        for row in snapshot["worktrees"]:
            path = normalized_path(row["path"])
            if path in worktrees:
                if isinstance(row.get("displayName"), str):
                    names[row["displayName"].casefold()] = path
                for agent in row.get("agents", []):
                    if session := agent.get("orcaSessionId"):
                        agents[session] = {"path": path, "state": agent.get("state"), "agentType": agent.get("agentType"),
                                           "prompt": str(agent.get("prompt") or "")[:2000]}
        closed, clean, quiet_runs = set(), set(), {}
        for task in tasks:
            if task["state"] not in ("interrupted", "failed") or not task["exit_confirmed"]:
                continue
            if not task["dispatch"] or not task["path"] or not task["run"]:
                continue
            path = normalized_path(task["path"])
            if path not in worktrees:
                continue
            observation = orca_read("orchestration", "worker-show", "--dispatch", task["dispatch"],
                                    "--full").get("observation", {})
            if (observation.get("status") == "exited" and observation.get("exactWorker") is True
                    and observation.get("addressable") is False and not observation.get("agentWait")):
                run = task["run"]
                if run not in quiet_runs:
                    quiet_runs[run] = mailbox_is_quiet(orca_read("orchestration", "inbox", "--run", run, "--limit", "100"))
                if not quiet_runs[run]:
                    continue
                closed.add(task["dispatch"])
                status = subprocess.run(["git", "-C", task["path"], "status", "--porcelain=v1", "--untracked-files=all"],
                                        capture_output=True, encoding="utf-8", check=True, timeout=5)
                if not status.stdout:
                    clean.add(path)
        schedules = orca_read("automations", "list")
        clear = schedules.get("automations") == [] and schedules.get("orphanCount") == 0
        return Inventory(True, worktrees, agents, frozenset(closed), frozenset(clean), clear, names)
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError):
        return Inventory(False, {}, {})


def worker_arguments(task, base_ref, brief_path, marker=None):
    return ("orchestration", "worker-start", "--environment", "local", "--worktree", "new-child",
            "--base-branch", base_ref, "--agent", task["provider"], "--model", task["model"],
            "--effort", task["effort"], "--name", marker or f"control-{task['id']}", "--setup", "skip",
            "--spec-file", str(brief_path), "--json", "--full")
