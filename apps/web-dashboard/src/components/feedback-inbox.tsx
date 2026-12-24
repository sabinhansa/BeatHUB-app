import { useEffect, useState } from "react";

import { NeedsCode } from "@/components/moderation";
import {
  readFeedback,
  setFeedbackHandled,
  type Feedback,
} from "@/lib/safety-api";

const PLATFORM: Record<Feedback["platform"], string> = {
  ios: "iPhone",
  android: "Android",
  web: "Web",
};
const quiet =
  "rounded-full border border-border px-4 py-2 text-sm disabled:opacity-50";
const code = (cause: unknown) =>
  cause instanceof Error ? cause.message : "unknown";

/** What people sent through the app's Feedback sheet, newest first. */
export function FeedbackInbox({ onSignOut }: { onSignOut: () => void }) {
  const [all, setAll] = useState(false);
  const [items, setItems] = useState<Feedback[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setItems(null);
    setError(null);
    readFeedback(!all, null).then(
      (page) => {
        if (!active) return;
        setItems(page.items);
        setCursor(page.nextCursor);
      },
      (cause: unknown) => active && setError(code(cause)),
    );
    return () => {
      active = false;
    };
  }, [all, version]);

  async function more() {
    try {
      const page = await readFeedback(!all, cursor);
      setItems((shown) => [...(shown ?? []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (cause) {
      setError(code(cause));
    }
  }
  async function mark(item: Feedback) {
    const handled = !item.handledAt;
    setSaving(item.id);
    setError(null);
    try {
      await setFeedbackHandled(item.id, handled);
      setItems((shown) =>
        (shown ?? []).flatMap((other) =>
          other.id !== item.id
            ? [other]
            : handled && !all
              ? []
              : [
                  {
                    ...other,
                    handledAt: handled ? new Date().toISOString() : null,
                  },
                ],
        ),
      );
    } catch (cause) {
      setError(code(cause));
    } finally {
      setSaving(null);
    }
  }

  if (error === "forbidden") return <NeedsCode onSignOut={onSignOut} />;
  return (
    <section className="mt-6" aria-label="Feedback">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={all}
          onChange={(e) => setAll(e.target.checked)}
        />
        Show handled ones too
      </label>
      {error && (
        <div role="alert" className="mt-5">
          <p className="text-sm text-destructive">
            Something went wrong. Nothing was lost.
          </p>
          <button
            className={`${quiet} mt-3`}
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
          {all ? "Nobody has sent feedback yet." : "Nothing new."}
        </p>
      ) : (
        <ul className="mt-5 flex flex-col gap-4">
          {items.map((item) => (
            <li
              key={item.id}
              className="rounded-2xl border border-border bg-card p-5"
            >
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">
                  @{item.sender.handle}
                </span>{" "}
                {item.sender.displayName}, {PLATFORM[item.platform]}
                {item.appVersion ? ` ${item.appVersion}` : ""},{" "}
                {new Date(item.createdAt).toLocaleString()}
              </p>
              <p className="mt-3 whitespace-pre-wrap break-words text-sm">
                {item.message}
              </p>
              <button
                className={`${quiet} mt-4`}
                disabled={saving === item.id}
                onClick={() => mark(item)}
              >
                {item.handledAt ? "Mark as new" : "Mark as handled"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {items && cursor && (
        <button className={`${quiet} mt-4`} onClick={more}>
          Show more
        </button>
      )}
    </section>
  );
}
