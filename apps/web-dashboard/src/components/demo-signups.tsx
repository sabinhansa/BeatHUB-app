import { useEffect, useState } from "react";

import { NeedsCode } from "@/components/moderation";
import {
  decideDemoSignup,
  deleteDemoSignup,
  readDemoSignups,
  type DemoSignup,
  type SignupStatus,
} from "@/lib/safety-api";

const TABS: { id: SignupStatus; label: string; empty: string }[] = [
  { id: "new", label: "New", empty: "Nobody is waiting for an answer." },
  { id: "accepted", label: "Accepted", empty: "Nobody accepted yet." },
  { id: "denied", label: "Denied", empty: "Nobody denied." },
];
const button =
  "min-h-11 rounded-full border border-border px-5 text-sm font-semibold disabled:opacity-50";
const code = (cause: unknown) =>
  cause instanceof Error ? cause.message : "unknown";

/** The address behind what somebody typed, or null when it is not a web link. */
function webLink(text: string) {
  const full = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const { protocol, hostname, href } = new URL(full);
    return /^https?:$/.test(protocol) && hostname.includes(".") ? href : null;
  } catch {
    return null;
  }
}

/** Who asked to join the demo on the landing page, newest first. */
export function DemoSignups({ onSignOut }: { onSignOut: () => void }) {
  const [status, setStatus] = useState<SignupStatus>("new");
  const [items, setItems] = useState<DemoSignup[] | null>(null);
  const [counts, setCounts] = useState<Record<SignupStatus, number> | null>(
    null,
  );
  const [cursor, setCursor] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setItems(null);
    setError(null);
    setDeleting(null);
    readDemoSignups(status, null).then(
      (page) => {
        if (!active) return;
        setItems(page.items);
        setCounts(page.counts);
        setCursor(page.nextCursor);
      },
      (cause: unknown) => active && setError(code(cause)),
    );
    return () => {
      active = false;
    };
  }, [status, version]);

  async function more() {
    try {
      const page = await readDemoSignups(status, cursor);
      setItems((shown) => [...(shown ?? []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (cause) {
      setError(code(cause));
    }
  }

  /** Moves one person out of this list, to another one or away for good. */
  async function move(item: DemoSignup, to: SignupStatus | null) {
    setSaving(item.id);
    setError(null);
    try {
      await (to ? decideDemoSignup(item.id, to) : deleteDemoSignup(item.id));
      setItems((shown) => (shown ?? []).filter(({ id }) => id !== item.id));
      setCounts(
        (now) =>
          now && {
            ...now,
            [item.status]: now[item.status] - 1,
            ...(to && { [to]: now[to] + 1 }),
          },
      );
    } catch (cause) {
      setError(code(cause));
    } finally {
      setSaving(null);
      setDeleting(null);
    }
  }

  if (error === "forbidden") return <NeedsCode onSignOut={onSignOut} />;
  return (
    <section className="mt-6 max-w-2xl" aria-label="Demo signups">
      <div className="flex flex-wrap gap-2">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            aria-pressed={status === id}
            onClick={() => setStatus(id)}
            className={`${button} aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground`}
          >
            {label}
            {counts ? ` (${counts[id]})` : ""}
          </button>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        Accepting adds the address to the invites. Nobody gets an email from
        here, so write to them yourself.
      </p>
      {error && (
        <div role="alert" className="mt-5">
          <p className="text-sm text-destructive">
            Something went wrong. Nothing was lost.
          </p>
          <button
            className={`${button} mt-3`}
            onClick={() => setVersion((v) => v + 1)}
          >
            Try again
          </button>
        </div>
      )}
      {!items ? (
        !error && <p className="mt-5 text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 && !cursor ? (
        <p className="mt-5 text-sm text-muted-foreground">
          {TABS.find(({ id }) => id === status)!.empty}
        </p>
      ) : (
        <ul className="mt-5 flex flex-col gap-4">
          {items.map((item) => {
            const href = item.link && webLink(item.link);
            const busy = saving === item.id;
            return (
              <li
                key={item.id}
                aria-label={item.name}
                className="rounded-2xl border border-border bg-card p-5"
              >
                <p className="break-words text-lg font-bold">{item.name}</p>
                <p className="mt-1 break-all">
                  <a href={`mailto:${item.email}`} className="text-primary">
                    {item.email}
                  </a>
                </p>
                {item.link && (
                  <p className="mt-1 break-all">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary"
                      >
                        {item.link}
                      </a>
                    ) : (
                      item.link
                    )}
                  </p>
                )}
                <p className="mt-1 text-sm text-muted-foreground">
                  Signed up {new Date(item.createdAt).toLocaleString()}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {deleting === item.id ? (
                    <>
                      <button
                        className={`${button} border-destructive text-destructive`}
                        disabled={busy}
                        onClick={() => move(item, null)}
                      >
                        Delete for good
                      </button>
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => setDeleting(null)}
                      >
                        Keep
                      </button>
                    </>
                  ) : (
                    <>
                      {item.status !== "accepted" && (
                        <button
                          className={`${button} border-primary bg-primary text-primary-foreground`}
                          disabled={busy}
                          onClick={() => move(item, "accepted")}
                        >
                          Accept
                        </button>
                      )}
                      {item.status !== "denied" && (
                        <button
                          className={button}
                          disabled={busy}
                          onClick={() => move(item, "denied")}
                        >
                          Deny
                        </button>
                      )}
                      {item.status !== "new" && (
                        <button
                          className={button}
                          disabled={busy}
                          onClick={() => move(item, "new")}
                        >
                          Undo
                        </button>
                      )}
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => setDeleting(item.id)}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {items && cursor && (
        <button className={`${button} mt-4`} onClick={more}>
          Show more
        </button>
      )}
    </section>
  );
}
