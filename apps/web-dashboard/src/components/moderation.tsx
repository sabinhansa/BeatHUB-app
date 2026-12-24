import { useCallback, useEffect, useState, type ReactNode } from "react";

import { Select, TextArea, TextInput } from "@/components/form-bits";
import {
  dismissReport,
  findContent,
  listBlockedTerms,
  loadSound,
  moderate,
  readQueue,
  rejectNotice,
  reviewDecision,
  setBlockedTerm,
  type Action,
  type ContentCase,
  type Decision,
  type Ground,
  type Notice,
  type Person,
  type Queue,
  type QueueName,
  type Report,
} from "@/lib/safety-api";

const REASONS: Record<string, string> = {
  spam: "Spam or scam",
  harassment: "Harassment or threats",
  hate: "Hate",
  sexual_content: "Nudity or sex",
  child_safety: "Harms someone under 18",
  violence: "Violence",
  self_harm: "Suicide or self-harm",
  impersonation: "Pretends to be someone else",
  copyright: "Uses music without permission",
  illegal: "Something else illegal",
  inappropriate_content: "Inappropriate content",
  other: "Something else",
};
const URGENT = new Set(["child_safety", "violence", "self_harm"]);
const NOTICE_KIND: Record<Notice["kind"], string> = {
  copyright: "Copyright claim",
  illegal: "Illegal content",
  child_safety: "Child safety",
};
const ACTION: Record<Action, string> = {
  remove: "Remove",
  warn: "Warn",
  suspend: "Suspend account",
};
const PAST: Record<Action, string> = {
  remove: "Removed",
  warn: "Warned",
  suspend: "Suspended",
};
const SAMPLES: Record<string, string> = {
  none: "No samples declared",
  royalty_free: "Royalty-free samples",
  cleared: "Cleared samples",
};

const message = (cause: unknown) => {
  const code = cause instanceof Error ? cause.message : "";
  if (code === "already_decided") return "This was already decided. Refresh.";
  if (code === "not_found") return "This is no longer there. Refresh.";
  if (code === "forbidden") return "This action isn't allowed.";
  if (code === "invalid_term")
    return "Use 3 to 60 letters or numbers, with single spaces.";
  return "Something went wrong. Try again.";
};
const when = (iso: string) => new Date(iso).toLocaleString();

const card = "rounded-2xl border border-border bg-card p-5";
const quiet =
  "rounded-full border border-border px-4 py-2 text-sm disabled:opacity-50";
const strong =
  "rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50";

function Tag({ children, alert }: { children: ReactNode; alert?: boolean }) {
  return (
    <span
      className={`rounded-full border px-2.5 py-0.5 text-xs ${alert ? "border-destructive/60 text-destructive" : "border-border text-muted-foreground"}`}
    >
      {children}
    </span>
  );
}

function PersonLine({ person }: { person: Person | null }) {
  if (!person)
    return (
      <span className="text-sm text-muted-foreground">Deleted account</span>
    );
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium">@{person.handle}</span>
      <span className="text-muted-foreground">{person.displayName}</span>
      {person.suspended && <Tag alert>Suspended</Tag>}
      {person.strikes > 0 && (
        <Tag alert={person.strikes >= 3}>
          {person.strikes} copyright{" "}
          {person.strikes === 1 ? "strike" : "strikes"}
        </Tag>
      )}
      {person.strikes >= 3 && !person.suspended && (
        <Tag alert>Suspension recommended</Tag>
      )}
    </span>
  );
}

/** One text field with a reason, and the buttons that send it. */
function ReasonForm({
  label,
  actions,
  onDone,
}: {
  label: string;
  actions: { label: string; run: (reason: string) => Promise<unknown> }[];
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(run: (reason: string) => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await run(reason.trim());
      onDone();
    } catch (cause) {
      setError(message(cause));
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm">
        {label}
        <TextArea
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {actions.map(({ label: name, run }) => (
          <button
            key={name}
            disabled={busy || !reason.trim()}
            onClick={() => send(run)}
            className={quiet}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

function DecideForm({
  content,
  notice,
  onDone,
}: {
  content: ContentCase;
  notice: Notice | null;
  onDone: () => void;
}) {
  const actions: Action[] = (["remove", "warn", "suspend"] as const).filter(
    (a) =>
      a === "remove"
        ? content.targetType !== "profile" && !content.removed
        : a !== "suspend" || !content.author?.suspended,
  );
  const [action, setAction] = useState<Action>(actions[0]);
  const [ground, setGround] = useState<Ground>(
    notice ? (notice.kind === "copyright" ? "copyright" : "illegal") : "terms",
  );
  const [statement, setStatement] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await moderate(
        content,
        action,
        ground,
        statement.trim(),
        notice?.id ?? null,
      );
      onDone();
    } catch (cause) {
      setError(message(cause));
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2"
    >
      <label className="flex flex-col gap-1.5 text-sm">
        Decision
        <Select
          value={action}
          onChange={(e) => setAction(e.target.value as Action)}
        >
          {actions.map((a) => (
            <option key={a} value={a}>
              {ACTION[a]}
            </option>
          ))}
        </Select>
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        Because of
        <Select
          value={ground}
          onChange={(e) => setGround(e.target.value as Ground)}
        >
          <option value="terms">Community Rules</option>
          <option value="copyright">Copyright</option>
          <option value="illegal">Illegal content</option>
        </Select>
      </label>
      <label className="flex flex-col gap-1.5 text-sm sm:col-span-2">
        Reason, as the person will read it
        <TextArea
          value={statement}
          maxLength={1000}
          required
          placeholder="Say what broke which rule, and how you found out."
          onChange={(e) => setStatement(e.target.value)}
        />
      </label>
      {action === "remove" && ground === "copyright" && (
        <p className="text-sm text-muted-foreground sm:col-span-2">
          This adds a copyright strike to the account.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {error}
        </p>
      )}
      <div>
        <button disabled={busy || !statement.trim()} className={strong}>
          {busy ? "Saving…" : ACTION[action]}
        </button>
      </div>
    </form>
  );
}

function Sound({ content }: { content: ContentCase }) {
  const [state, setState] = useState<"idle" | "loading" | "none" | string>(
    "idle",
  );
  useEffect(
    () => () => {
      if (state.startsWith("blob:")) URL.revokeObjectURL(state);
    },
    [state],
  );
  if (state.startsWith("blob:"))
    return <audio controls src={state} className="mt-3 w-full max-w-md" />;
  return (
    <button
      disabled={state !== "idle"}
      className={`${quiet} mt-3`}
      onClick={() => {
        setState("loading");
        loadSound(content).then(
          (url) => setState(url ?? "none"),
          () => setState("none"),
        );
      }}
    >
      {state === "idle"
        ? "Listen"
        : state === "loading"
          ? "Loading…"
          : "No sound available"}
    </button>
  );
}

function CaseView({
  content,
  notice = null,
  onDone,
  children,
}: {
  content: ContentCase;
  notice?: Notice | null;
  onDone: () => void;
  children?: ReactNode;
}) {
  const [deciding, setDeciding] = useState(false);
  const closed =
    content.removed && (content.author?.suspended ?? true) && !deciding;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Tag>{content.targetType}</Tag>
        <PersonLine person={content.author} />
        {content.removed && <Tag>Removed</Tag>}
        {!content.exists && <Tag>Deleted by its author</Tag>}
        {content.openReports > 1 && (
          <Tag>{content.openReports} open reports</Tag>
        )}
      </div>
      {content.text && (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm">
          {content.text}
        </p>
      )}
      {(content.targetType === "post" || content.targetType === "listing") &&
        content.exists && (
          <>
            <p className="mt-2 text-xs text-muted-foreground">
              {content.rights
                ? `${SAMPLES[content.rights.samples]}${content.rights.details ? `: ${content.rights.details}` : ""}`
                : "No rights declaration on file"}
            </p>
            {!content.removed && <Sound content={content} />}
          </>
        )}
      {content.exists && !closed && !deciding && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={strong} onClick={() => setDeciding(true)}>
            Decide
          </button>
          {children}
        </div>
      )}
      {!content.exists && children && <div className="mt-4">{children}</div>}
      {deciding && (
        <DecideForm content={content} notice={notice} onDone={onDone} />
      )}
    </div>
  );
}

function ReportCard({
  report,
  onDone,
}: {
  report: Report;
  onDone: () => void;
}) {
  const [dismissing, setDismissing] = useState(false);
  const open = report.status === "open";
  return (
    <li className={card}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Tag alert={URGENT.has(report.reasonCode)}>
          {REASONS[report.reasonCode] ?? report.reasonCode}
        </Tag>
        <span className="text-muted-foreground">
          {when(report.createdAt)}, reported by{" "}
          {report.reporter ? `@${report.reporter.handle}` : "a deleted account"}
        </span>
        {!open && (
          <Tag>{report.status === "reviewed" ? "Acted on" : "Dismissed"}</Tag>
        )}
      </div>
      {report.note && <p className="mb-3 text-sm">“{report.note}”</p>}
      {report.excerpt && report.excerpt !== report.content.text && (
        <p className="mb-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">
          When reported: {report.excerpt}
        </p>
      )}
      <CaseView content={report.content} onDone={onDone}>
        {open && !dismissing && (
          <button className={quiet} onClick={() => setDismissing(true)}>
            Dismiss report
          </button>
        )}
      </CaseView>
      {dismissing && (
        <ReasonForm
          label="Why no rule was broken (only moderators see this)"
          actions={[
            {
              label: "Dismiss report",
              run: (reason) => dismissReport(report.id, reason),
            },
          ]}
          onDone={onDone}
        />
      )}
    </li>
  );
}

function Finder({
  notice,
  onDone,
}: {
  notice: Notice | null;
  onDone: () => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<ContentCase[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function search(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      setFound(await findContent(query));
    } catch (cause) {
      setError(message(cause));
    }
  }
  return (
    <div className="mt-4">
      <form onSubmit={search} className="flex max-w-md gap-2">
        <TextInput
          aria-label="Handle or title"
          placeholder="Handle or title"
          value={query}
          minLength={2}
          required
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className={quiet}>Find</button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {found && found.length === 0 && (
        <p className="mt-3 text-sm text-muted-foreground">Nothing found.</p>
      )}
      <ul className="mt-3 flex flex-col gap-3">
        {found?.map((content) => (
          <li
            key={`${content.targetType}:${content.targetId}`}
            className="rounded-xl border border-border p-4"
          >
            <CaseView content={content} notice={notice} onDone={onDone} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function NoticeCard({
  notice,
  onDone,
}: {
  notice: Notice;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<"find" | "reject" | null>(null);
  const rows: [string, string | null][] = [
    [
      "From",
      [
        notice.name,
        notice.organisation,
        notice.capacity === "agent"
          ? "acting for the owner"
          : notice.capacity && "owner",
      ]
        .filter(Boolean)
        .join(", ") || "Anonymous",
    ],
    ["Email", notice.email],
    ["Original work", notice.work],
    ["Where it is", notice.location],
    ["Why", notice.explanation],
    ["Signed", notice.signature],
    ["Answer", notice.resolution],
  ];
  return (
    <li className={card}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Tag alert={notice.kind === "child_safety"}>
          {NOTICE_KIND[notice.kind]}
        </Tag>
        <span className="text-muted-foreground">{when(notice.createdAt)}</span>
        {notice.status !== "open" && (
          <Tag>{notice.status === "accepted" ? "Accepted" : "Rejected"}</Tag>
        )}
      </div>
      <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
        {rows.map(([label, value]) =>
          value ? (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="whitespace-pre-wrap break-words">{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {notice.status === "open" && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={strong} onClick={() => setMode("find")}>
            Find the content
          </button>
          <button className={quiet} onClick={() => setMode("reject")}>
            Reject
          </button>
        </div>
      )}
      {mode === "find" && <Finder notice={notice} onDone={onDone} />}
      {mode === "reject" && (
        <ReasonForm
          label="Reason, as the sender will read it"
          actions={[
            {
              label: "Reject notice",
              run: (reason) => rejectNotice(notice.id, reason),
            },
          ]}
          onDone={onDone}
        />
      )}
    </li>
  );
}

function DecisionCard({
  decision,
  onDone,
}: {
  decision: Decision;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const waiting = decision.appeal !== null && !decision.reviewedAt;
  return (
    <li className={card}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Tag>
          {PAST[decision.action]}: {decision.targetType}
        </Tag>
        <PersonLine person={decision.subject} />
        <span className="text-muted-foreground">
          {when(decision.createdAt)}
        </span>
        {decision.reversedAt && <Tag>Taken back</Tag>}
        {waiting && <Tag alert>Appeal waiting</Tag>}
      </div>
      {decision.excerpt && (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">
          {decision.excerpt}
        </p>
      )}
      <p className="mt-3 text-sm">Reason: {decision.statement}</p>
      {decision.appeal && (
        <p className="mt-3 whitespace-pre-wrap break-words text-sm">
          Appeal: {decision.appeal}
        </p>
      )}
      {decision.review && (
        <p className="mt-3 text-sm">Answer: {decision.review}</p>
      )}
      {!decision.reversedAt && !open && (
        <button className={`${quiet} mt-4`} onClick={() => setOpen(true)}>
          {waiting ? "Answer" : "Take back"}
        </button>
      )}
      {open && (
        <ReasonForm
          label="Reason, as the person will read it"
          actions={[
            {
              label: "Take the decision back",
              run: (reason) => reviewDecision(decision.id, true, reason),
            },
            ...(decision.reviewedAt
              ? []
              : [
                  {
                    label: "Keep the decision",
                    run: (reason: string) =>
                      reviewDecision(decision.id, false, reason),
                  },
                ]),
          ]}
          onDone={onDone}
        />
      )}
    </li>
  );
}

function WordFilter() {
  const [terms, setTerms] = useState<
    { term: string; anywhere: boolean }[] | null
  >(null);
  const [term, setTerm] = useState("");
  const [anywhere, setAnywhere] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = useCallback(
    async (run: () => Promise<unknown>, done?: () => void) => {
      setError(null);
      try {
        await run();
        done?.();
        setTerms(await listBlockedTerms());
      } catch (cause) {
        setError(message(cause));
      }
    },
    [],
  );
  useEffect(() => {
    change(async () => undefined);
  }, [change]);
  return (
    <div className={card}>
      <p className="text-sm text-muted-foreground">
        Text with one of these words can't be posted. Keep the list short: a
        word here is refused in every song title too.
      </p>
      <form
        className="mt-4 flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          change(
            () => setBlockedTerm(term, anywhere, true),
            () => setTerm(""),
          );
        }}
      >
        <div className="w-56">
          <TextInput
            aria-label="Word to block"
            value={term}
            required
            onChange={(e) => setTerm(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={anywhere}
            onChange={(e) => setAnywhere(e.target.checked)}
          />
          Also inside longer words
        </label>
        <button className={strong}>Block word</button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <ul className="mt-4 flex flex-wrap gap-2">
        {terms?.map((entry) => (
          <li
            key={entry.term}
            className="flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm"
          >
            {entry.anywhere ? `…${entry.term}…` : entry.term}
            <button
              aria-label={`Allow ${entry.term}`}
              className="text-muted-foreground hover:text-foreground"
              onClick={() =>
                change(() => setBlockedTerm(entry.term, entry.anywhere, false))
              }
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const VIEWS = {
  reports: "Reports",
  notices: "Takedown notices",
  decisions: "Decisions and appeals",
  find: "Find content",
  words: "Word filter",
} as const;
type View = keyof typeof VIEWS;

/** What an admin with a password session sees where the server asks for an email code. */
export function NeedsCode({ onSignOut }: { onSignOut: () => void }) {
  return (
    <div className={`${card} mt-6 max-w-md`}>
      <h2 className="font-display text-lg font-semibold">
        Sign in with an email code
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        This page needs a sign-in with an email code. A password isn't enough.
      </p>
      <button className={`${strong} mt-4`} onClick={onSignOut}>
        Sign in again
      </button>
    </div>
  );
}

export function Moderation({ onSignOut }: { onSignOut: () => void }) {
  const [view, setView] = useState<View>("reports");
  const [all, setAll] = useState(false);
  const [queue, setQueue] = useState<Queue<Report | Notice | Decision> | null>(
    null,
  );
  const [counts, setCounts] = useState<Partial<Record<QueueName, number>>>({});
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const listed = view === "find" || view === "words" ? null : view;

  useEffect(() => {
    if (!listed) return;
    let active = true;
    setQueue(null);
    setError(null);
    readQueue<Report | Notice | Decision>(listed, !all, null).then(
      (next) => {
        if (!active) return;
        setQueue(next);
        setCounts(next.open);
      },
      (cause: unknown) => {
        if (active)
          setError(cause instanceof Error ? cause.message : "unknown");
      },
    );
    return () => {
      active = false;
    };
  }, [all, listed, version]);

  const refresh = () => setVersion((v) => v + 1);
  async function more() {
    if (!listed || !queue?.nextCursor) return;
    try {
      const next = await readQueue<Report | Notice | Decision>(
        listed,
        !all,
        queue.nextCursor,
      );
      setQueue({ ...next, items: [...queue.items, ...next.items] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "unknown");
    }
  }

  if (error === "forbidden") return <NeedsCode onSignOut={onSignOut} />;

  return (
    <section className="mt-6" aria-label="Moderation">
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(VIEWS) as View[]).map((name) => (
          <button
            key={name}
            aria-pressed={view === name}
            onClick={() => setView(name)}
            className={`rounded-full border px-4 py-2 text-sm ${view === name ? "border-primary text-foreground" : "border-border text-muted-foreground"}`}
          >
            {VIEWS[name]}
            {name in counts && counts[name as QueueName]
              ? ` (${counts[name as QueueName]})`
              : ""}
          </button>
        ))}
        {listed && (
          <label className="ml-auto flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={all}
              onChange={(e) => setAll(e.target.checked)}
            />
            Show handled ones too
          </label>
        )}
      </div>

      <div className="mt-5">
        {view === "words" ? (
          <WordFilter />
        ) : view === "find" ? (
          <Finder key={version} notice={null} onDone={refresh} />
        ) : error ? (
          <div role="alert">
            <p className="text-sm text-destructive">Couldn't load the queue.</p>
            <button className={`${quiet} mt-3`} onClick={refresh}>
              Try again
            </button>
          </div>
        ) : !queue ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : queue.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {all ? "Nothing here yet." : "Nothing is waiting."}
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-4">
              {queue.items.map((item) =>
                "reasonCode" in item ? (
                  <ReportCard key={item.id} report={item} onDone={refresh} />
                ) : "location" in item ? (
                  <NoticeCard key={item.id} notice={item} onDone={refresh} />
                ) : (
                  <DecisionCard
                    key={item.id}
                    decision={item}
                    onDone={refresh}
                  />
                ),
              )}
            </ul>
            {queue.nextCursor && (
              <button className={`${quiet} mt-4`} onClick={more}>
                Show more
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
