"""Durable queue, observations and recovery metadata. Payloads stay local."""

from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import time

from .consumption import forecasts, observation_delta


SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS observations (
    provider TEXT NOT NULL, name TEXT NOT NULL, observed REAL NOT NULL,
    used REAL NOT NULL, minutes INTEGER NOT NULL, resets REAL NOT NULL,
    PRIMARY KEY (provider, name, observed, resets)
);
CREATE TABLE IF NOT EXISTS sources (
    provider TEXT PRIMARY KEY, available INTEGER NOT NULL, detail TEXT NOT NULL,
    windows TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY, issue INTEGER NOT NULL, role TEXT NOT NULL,
    spec TEXT NOT NULL, digest TEXT NOT NULL, approved TEXT, base_ref TEXT NOT NULL,
    provider TEXT NOT NULL, model TEXT NOT NULL, effort TEXT NOT NULL,
    estimate REAL NOT NULL, priority INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'queued'
);
CREATE TABLE IF NOT EXISTS dependencies (
    task TEXT NOT NULL REFERENCES tasks(id), dependency TEXT NOT NULL REFERENCES tasks(id),
    PRIMARY KEY (task, dependency)
);
CREATE TABLE IF NOT EXISTS checkpoints (
    task TEXT PRIMARY KEY REFERENCES tasks(id), session TEXT, dispatch TEXT, run TEXT,
    path TEXT, branch TEXT, commit_hash TEXT, exit_confirmed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY, time REAL NOT NULL, category TEXT NOT NULL, detail TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS decisions (
    task TEXT PRIMARY KEY REFERENCES tasks(id), action TEXT NOT NULL, detail TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS metrics (
    provider TEXT NOT NULL, session TEXT NOT NULL, sample TEXT NOT NULL,
    seen REAL NOT NULL, model TEXT, input_tokens INTEGER, output_tokens INTEGER,
    cached_tokens INTEGER, cache_write_tokens INTEGER,
    PRIMARY KEY (provider, session, sample)
);
CREATE TABLE IF NOT EXISTS recovery_specs (
    task TEXT PRIMARY KEY REFERENCES tasks(id), fingerprint TEXT NOT NULL,
    note TEXT NOT NULL, approved TEXT
);
CREATE TABLE IF NOT EXISTS execution_leases (
    id TEXT PRIMARY KEY, task TEXT NOT NULL REFERENCES tasks(id), sequence INTEGER NOT NULL,
    state TEXT NOT NULL, action TEXT NOT NULL, created REAL NOT NULL, expires REAL NOT NULL,
    marker TEXT NOT NULL UNIQUE, source TEXT, receipt TEXT,
    UNIQUE (task, sequence)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_execution ON execution_leases(task)
    WHERE state NOT IN ('settled','released');
CREATE TABLE IF NOT EXISTS route_overrides (
    task TEXT PRIMARY KEY REFERENCES tasks(id), provider TEXT NOT NULL, model TEXT NOT NULL,
    effort TEXT NOT NULL, estimate REAL NOT NULL, fingerprint TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS failover_approvals (
    task TEXT PRIMARY KEY REFERENCES tasks(id), fingerprint TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS management_roles (
    role TEXT PRIMARY KEY, epoch INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'vacant',
    provider TEXT, model TEXT, effort TEXT, session TEXT, path TEXT, branch TEXT,
    claimed REAL, renewed REAL, expires REAL, reason TEXT, started REAL, handoff_commit TEXT,
    unclean INTEGER NOT NULL DEFAULT 0, successor TEXT, successor_approved TEXT
);
CREATE TABLE IF NOT EXISTS context_observations (
    role TEXT NOT NULL, epoch INTEGER NOT NULL, session TEXT NOT NULL, observed REAL NOT NULL,
    used REAL NOT NULL, source TEXT NOT NULL, PRIMARY KEY (role, epoch, observed)
);
CREATE TABLE IF NOT EXISTS role_launches (
    id TEXT PRIMARY KEY, role TEXT NOT NULL REFERENCES management_roles(role), epoch INTEGER NOT NULL,
    state TEXT NOT NULL, created REAL NOT NULL, expires REAL NOT NULL, marker TEXT NOT NULL UNIQUE,
    source TEXT NOT NULL, receipt TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_role_launch ON role_launches(role)
    WHERE state NOT IN ('settled','released');
CREATE TABLE IF NOT EXISTS consumption (
    cohort TEXT NOT NULL, provider TEXT NOT NULL, role TEXT NOT NULL, model TEXT NOT NULL, effort TEXT NOT NULL,
    window TEXT NOT NULL, minutes INTEGER NOT NULL, before_observed REAL NOT NULL, after_observed REAL NOT NULL,
    before_used REAL NOT NULL, after_used REAL NOT NULL, baseline REAL NOT NULL,
    before_reset REAL NOT NULL, after_reset REAL NOT NULL,
    result TEXT NOT NULL, delta REAL, single_route INTEGER NOT NULL,
    PRIMARY KEY (cohort, provider, window)
);
"""


class Store:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript(SCHEMA)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.directory / "control.sqlite3", timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            with db:
                yield db
        finally:
            db.close()

    def get(self, name, default=None, db=None):
        if db is None:
            with self.connect() as db:
                return self.get(name, default, db)
        row = db.execute("SELECT value FROM settings WHERE name=?", (name,)).fetchone()
        return json.loads(row["value"]) if row else default

    def set(self, name, value):
        with self.connect() as db:
            db.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (name, json.dumps(value)))

    def enqueue(self, issue, role, spec, route, priority, depends, base_ref, lane=None):
        if not spec.strip() or len(spec.encode()) > 64_000 or issue <= 0:
            raise ValueError("A positive GitHub issue number and a brief of up to 64 KiB are required")
        ident = f"{issue}-{role}"
        if lane is not None:
            if not re.fullmatch(r"[a-z0-9]{1,16}", lane):
                raise ValueError("A task lane must use up to 16 lowercase letters or digits")
            ident += f"-{lane}"
        fingerprint = json.dumps([spec, route.__dict__, base_ref, sorted(set(depends))], sort_keys=True)
        digest = hashlib.sha256(fingerprint.encode()).hexdigest()
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            prior = db.execute("SELECT digest FROM tasks WHERE id=?", (ident,)).fetchone()
            if prior:
                if prior["digest"] != digest:
                    raise ValueError(f"{ident} already exists with a different approved-input fingerprint")
                return ident
            if ident in depends:
                raise ValueError("A task cannot depend on itself")
            db.execute("""INSERT INTO tasks (id,issue,role,spec,digest,base_ref,provider,model,effort,estimate,priority)
                          VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                       (ident, issue, role, spec, digest, base_ref, route.provider, route.model, route.effort,
                        route.estimate, priority))
            try:
                db.executemany("INSERT INTO dependencies VALUES (?,?)", ((ident, dep) for dep in set(depends)))
            except sqlite3.IntegrityError as exc:
                raise ValueError("Queue dependencies before tasks that reference them") from exc
            self._event(db, "queue", ident)
        return ident

    def approve(self, task, digest):
        with self.connect() as db:
            result = db.execute("UPDATE tasks SET approved=digest WHERE id=? AND digest=?", (task, digest))
            if result.rowcount != 1:
                approval = db.execute("UPDATE recovery_specs SET approved=fingerprint WHERE task=? AND fingerprint=?",
                                      (task, digest))
                if approval.rowcount != 1:
                    raise ValueError("Task ID or approval fingerprint does not match")
            self._event(db, "approved", task)

    def revoke(self, task):
        with self.connect() as db:
            if db.execute("UPDATE tasks SET approved=NULL WHERE id=?", (task,)).rowcount != 1:
                raise ValueError("Unknown task")
            db.execute("UPDATE recovery_specs SET approved=NULL WHERE task=?", (task,))
            db.execute("DELETE FROM failover_approvals WHERE task=?", (task,))
            self._event(db, "approval withdrawn", task)

    def approve_failover(self, task, fingerprint):
        """Record approval of one exact failover plan. The scheduler honors it only while it still matches."""
        with self.connect() as db:
            if not db.execute("SELECT 1 FROM tasks WHERE id=?", (task,)).fetchone() or not re.fullmatch(r"[a-f0-9]{64}", fingerprint):
                raise ValueError("Task ID or failover fingerprint does not match")
            db.execute("INSERT OR REPLACE INTO failover_approvals VALUES (?,?)", (task, fingerprint))
            self._event(db, "approved", f"{task}: failover")

    def tasks(self, db=None):
        if db is None:
            with self.connect() as db:
                return self.tasks(db)
        rows = db.execute("""SELECT tasks.*, checkpoints.session, checkpoints.dispatch, checkpoints.run,
                                 checkpoints.path, checkpoints.branch, checkpoints.commit_hash,
                                 checkpoints.exit_confirmed, recovery_specs.note AS resume_note,
                                 recovery_specs.fingerprint AS resume_fingerprint, recovery_specs.approved AS resume_approval,
                                 execution_leases.state AS execution_state
                                 FROM tasks LEFT JOIN checkpoints ON tasks.id=checkpoints.task
                                 LEFT JOIN recovery_specs ON tasks.id=recovery_specs.task
                                 LEFT JOIN execution_leases ON tasks.id=execution_leases.task
                                  AND execution_leases.state NOT IN ('settled','released')
                                 ORDER BY priority DESC, issue, role""").fetchall()
        dependencies = db.execute("SELECT task,dependency FROM dependencies ORDER BY dependency").fetchall()
        result = {row["id"]: dict(row) | {"dependencies": []} for row in rows}
        for row in dependencies:
            result[row["task"]]["dependencies"].append(row["dependency"])
        approvals = {row["task"]: row["fingerprint"] for row in db.execute("SELECT * FROM failover_approvals")}
        overrides = {row["task"]: dict(row) for row in db.execute("SELECT * FROM route_overrides")}
        for ident, task in result.items():
            task["primary"] = {name: task[name] for name in ("provider", "model", "effort", "estimate")}
            task["failover_approval"] = approvals.get(ident)
            task["failover"] = None
            if ident in overrides:
                # An admitted or running failover occupies the alternate provider until the checkpoint settles.
                task.update({name: overrides[ident][name] for name in ("provider", "model", "effort", "estimate")})
                task["failover"] = overrides[ident]["fingerprint"]
        return list(result.values())

    def checkpoint(self, task, state, session, dispatch, run, path, branch, commit, exit_confirmed, resume_note=None):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT state,digest FROM tasks WHERE id=?", (task,)).fetchone()
            if not row or (row["state"] == "done" and state != "done"):
                raise ValueError("Unknown task or task already settled")
            db.execute("UPDATE tasks SET state=? WHERE id=?", (state, task))
            db.execute("""INSERT INTO checkpoints VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(task) DO UPDATE SET
                         session=COALESCE(excluded.session,checkpoints.session),
                         dispatch=COALESCE(excluded.dispatch,checkpoints.dispatch),
                         run=COALESCE(excluded.run,checkpoints.run), path=COALESCE(excluded.path,checkpoints.path),
                         branch=COALESCE(excluded.branch,checkpoints.branch),
                         commit_hash=COALESCE(excluded.commit_hash,checkpoints.commit_hash),
                         exit_confirmed=excluded.exit_confirmed""",
                       (task, session, dispatch, run, path, branch, commit, int(exit_confirmed)))
            if state in ("interrupted", "failed"):
                # A replacement is planned from the configured route again; failback is the default.
                db.execute("DELETE FROM route_overrides WHERE task=?", (task,))
            if state == "done":
                db.execute("UPDATE execution_leases SET state='settled' WHERE task=? AND state='started'", (task,))
            db.execute("DELETE FROM recovery_specs WHERE task=?", (task,))
            if resume_note:
                record = db.execute("SELECT * FROM checkpoints WHERE task=?", (task,)).fetchone()
                if (state not in ("interrupted", "failed") or not resume_note.strip()
                        or len(resume_note.encode()) > 12000 or not all(record[name] for name in
                            ("session", "dispatch", "run", "path", "branch", "commit_hash"))):
                    raise ValueError("Replacement requires a complete interrupted checkpoint and concise resume note")
                payload = (row["digest"], dict(record), resume_note)
                digest = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
                db.execute("INSERT INTO recovery_specs VALUES (?,?,?,NULL)", (task, digest, resume_note))
            else:
                digest = None
            self._event(db, "checkpoint", f"{task}: {state}")
        return digest

    def record_source(self, provider, windows, detail):
        with self.connect() as db:
            before = db.execute("SELECT available,detail FROM sources WHERE provider=?", (provider,)).fetchone()
            availability = bool(windows)
            now = time.time()
            if availability:
                db.execute("DELETE FROM settings WHERE name=?", (f"outage_since:{provider}",))
            else:
                # Keep the first failure of an unbroken outage so failover can apply a grace period.
                db.execute("INSERT OR IGNORE INTO settings VALUES (?,?)", (f"outage_since:{provider}", json.dumps(now)))
            db.execute("INSERT OR REPLACE INTO sources VALUES (?,?,?,?)",
                       (provider, int(availability), detail, json.dumps({w[0]: [w[1], w[4]] for w in windows})))
            db.executemany("INSERT OR REPLACE INTO observations VALUES (?,?,?,?,?,?)",
                           ((provider, *window) for window in windows))
            db.execute("DELETE FROM observations WHERE observed < ?", (time.time() - 31 * 86400,))
            if before is None or tuple(before) != (int(availability), detail):
                self._event(db, "telemetry", f"{provider}: {detail}")

    def quotas(self, db=None):
        if db is None:
            with self.connect() as db:
                return self.quotas(db)
        return self._quotas(db)

    @staticmethod
    def _quotas(db):
        result = {}
        for source in db.execute("SELECT * FROM sources"):
            provider = source["provider"]
            names = json.loads(source["windows"])
            rows = db.execute("""SELECT * FROM (
                SELECT *, ROW_NUMBER() OVER (PARTITION BY name ORDER BY observed DESC) AS newest
                FROM observations WHERE provider=?
            ) WHERE newest <= 256 ORDER BY observed DESC""", (provider,)).fetchall()
            history = {}
            for row in rows:
                history.setdefault(row["name"], []).append(dict(row))
            current = {name: next((row for row in history.get(name, [])
                                  if [row["observed"], row["resets"]] == key), None)
                       for name, key in names.items()}
            since = db.execute("SELECT value FROM settings WHERE name=?", (f"outage_since:{provider}",)).fetchone()
            result[provider] = dict(source) | {"history": history, "current": current,
                                               "outage_since": json.loads(since["value"]) if since else None}
        return result

    def record_consumption(self, cohort, task, before, after, single_route):
        names = sorted(set(before) & set(after))
        if not cohort or not names:
            raise ValueError("Measurement requires a cohort and matching account window names")
        with self.connect() as db:
            for name in names:
                first, last = before[name], after[name]
                status, delta = observation_delta(first, last)
                db.execute("""INSERT OR IGNORE INTO consumption
                    (cohort,provider,role,model,effort,window,minutes,before_observed,after_observed,
                     before_used,after_used,baseline,before_reset,after_reset,result,delta,single_route)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                           (cohort, task["provider"], task["role"], task["model"], task["effort"], name,
                            first["minutes"], first["observed"], last["observed"], first["used"], last["used"],
                            task["estimate"], first["resets"], last["resets"], status, delta, int(single_route)))

    def calibration(self, db=None):
        if db is None:
            with self.connect() as db:
                return self.calibration(db)
        # Deduplicate repeated imports of the same account window interval.
        rows = db.execute("""SELECT DISTINCT provider,role,model,effort,window,minutes,delta,single_route,
                            before_observed,after_observed FROM consumption WHERE delta IS NOT NULL""")
        return forecasts(rows)

    def metric(self, provider, session, sample, seen, model, counts):
        values = [value if type(value) is int and value >= 0 else None for value in counts]
        if all(value is None for value in values) or not session:
            return
        with self.connect() as db:
            db.execute("INSERT OR REPLACE INTO metrics VALUES (?,?,?,?,?,?,?,?,?)",
                       (provider, session, sample, seen, model, *values))
            db.execute("DELETE FROM metrics WHERE seen < ?", (seen - 31 * 86400,))

    def recent_metrics(self):
        with self.connect() as db:
            return [dict(row) for row in db.execute("SELECT * FROM metrics ORDER BY seen DESC LIMIT 5")]

    def save_decisions(self, decisions):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            previous = {r[0]: (r[1], r[2]) for r in db.execute("SELECT * FROM decisions")}
            db.execute("DELETE FROM decisions")
            for task, decision in decisions.items():
                db.execute("INSERT INTO decisions VALUES (?,?,?)", (task, decision.action, decision.detail))
                if previous.get(task) != (decision.action, decision.detail):
                    self._event(db, "dry-run", f"{task}: {decision.action} ({decision.detail})")

    def events(self, limit=10):
        with self.connect() as db:
            return [dict(row) for row in db.execute("SELECT * FROM events ORDER BY id DESC LIMIT ?", (limit,))]

    def note(self, category, detail):
        with self.connect() as db:
            self._event(db, category, detail)

    @staticmethod
    def _event(db, name, detail):
        db.execute("INSERT INTO events(time,category,detail) VALUES (?,?,?)", (time.time(), name, detail))
        db.execute("DELETE FROM events WHERE id <= (SELECT MAX(id)-2000 FROM events)")
