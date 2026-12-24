import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { Field, Select, TextArea, TextInput } from "@/components/form-bits";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import {
  submitTakedown,
  takedownStatus,
  type NoticeStatus,
  type TakedownInput,
} from "@/lib/safety-api";

export const Route = createFileRoute("/legal/takedown")({
  head: () => ({
    meta: [
      { title: "Report content — BeatHub" },
      {
        name: "description",
        content:
          "Report a copy of your work or illegal content on BeatHub. No account needed.",
      },
    ],
  }),
  component: TakedownPage,
});

const EMPTY: TakedownInput = {
  kind: "copyright",
  name: "",
  email: "",
  organisation: "",
  capacity: "owner",
  work: "",
  location: "",
  explanation: "",
  signature: "",
  goodFaith: false,
  accurate: false,
};
const failure = (cause: unknown) => {
  const code = cause instanceof Error ? cause.message : "";
  if (code === "slow_down")
    return "We're getting a lot of reports right now. Try again in an hour.";
  if (code === "invalid_notice")
    return "Something is missing. Check the form and send it again.";
  return "Couldn't send this. Check your connection and try again.";
};
const button =
  "rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50";

function TakedownPage() {
  return (
    <div className="min-h-screen">
      <SiteNav />
      <main className="mx-auto max-w-2xl px-5 py-12 sm:py-16">
        <h1 className="font-display text-4xl font-bold">Report content</h1>
        <p className="mt-3 text-muted-foreground">
          For a copy of your work, or anything illegal on BeatHub. You don't
          need an account. A person reads every report.{" "}
          <Link
            to="/legal/$page"
            params={{ page: "copyright" }}
            className="text-primary underline-offset-4 hover:underline"
          >
            How we handle copyright
          </Link>
        </p>
        <TakedownForm />
        <StatusForm />
      </main>
      <SiteFooter />
    </div>
  );
}

function TakedownForm() {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const text = (key: keyof TakedownInput) => ({
    value: String(form[key]),
    onChange: (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) => setForm({ ...form, [key]: e.target.value }),
  });
  const check = (key: "goodFaith" | "accurate") => ({
    type: "checkbox",
    required: true,
    className: "mt-1",
    checked: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm({ ...form, [key]: e.target.checked }),
  });
  const copyright = form.kind === "copyright";
  const anonymous = form.kind === "child_safety";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const sent = await submitTakedown(
        copyright
          ? form
          : {
              ...form,
              work: "",
              capacity: "",
              signature: "",
              organisation: "",
            },
      );
      setReference(sent.reference);
      setForm(EMPTY);
    } catch (cause) {
      setError(failure(cause));
    } finally {
      setBusy(false);
    }
  }

  if (reference)
    return (
      <section
        role="status"
        className="mt-8 rounded-2xl border border-border bg-card p-6"
      >
        <h2 className="font-display text-xl font-semibold">We got it</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Keep this reference. With it you can check the result below.
        </p>
        <p className="mt-3 break-all font-mono text-sm">{reference}</p>
        <button
          className="mt-4 text-sm text-primary"
          onClick={() => setReference(null)}
        >
          Report something else
        </button>
      </section>
    );

  return (
    <form onSubmit={submit} className="mt-8 flex flex-col gap-5">
      <Field label="What is it about?" required>
        <Select {...text("kind")}>
          <option value="copyright">A copy of my work</option>
          <option value="illegal">Something illegal</option>
          <option value="child_safety">Sexual abuse of a child</option>
        </Select>
      </Field>
      {anonymous && (
        <p className="text-sm">
          You can leave out your name and email. If a child is in danger now,
          call 112.
        </p>
      )}
      <Field
        label="Where is it on BeatHub?"
        hint="A link, or the handle and the title"
        required
      >
        <TextArea {...text("location")} required maxLength={2000} />
      </Field>
      {copyright && (
        <Field
          label="Your original work"
          hint="Title and artist, and a link if there is one"
          required
        >
          <TextArea {...text("work")} required maxLength={2000} />
        </Field>
      )}
      <Field
        label={
          copyright ? "Why is this use not allowed?" : "Why is it illegal?"
        }
        required
      >
        <TextArea {...text("explanation")} required maxLength={4000} />
      </Field>
      <Field label="Your name" required={!anonymous}>
        <TextInput
          {...text("name")}
          required={!anonymous}
          maxLength={200}
          autoComplete="name"
        />
      </Field>
      <Field label="Your email" required={!anonymous}>
        <TextInput
          {...text("email")}
          type="email"
          required={!anonymous}
          maxLength={320}
          autoComplete="email"
        />
      </Field>
      {copyright && (
        <>
          <Field label="Company or label">
            <TextInput
              {...text("organisation")}
              maxLength={200}
              autoComplete="organization"
            />
          </Field>
          <Field label="You are" required>
            <Select {...text("capacity")}>
              <option value="owner">The owner of the work</option>
              <option value="agent">Acting for the owner</option>
            </Select>
          </Field>
          <Field label="Signature" hint="Type your full name" required>
            <TextInput {...text("signature")} required maxLength={200} />
          </Field>
        </>
      )}
      <label className="flex gap-3 text-sm">
        <input {...check("goodFaith")} />
        <span>
          {copyright
            ? "I believe in good faith that the owner, their agent or the law does not allow this use."
            : "I believe in good faith that what I say here is true."}
        </span>
      </label>
      <label className="flex gap-3 text-sm">
        <input {...check("accurate")} />
        <span>
          This report is accurate and complete. I know that a false claim can
          have legal consequences.
        </span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div>
        <button disabled={busy} className={button}>
          {busy ? "Sending…" : "Send report"}
        </button>
      </div>
    </form>
  );
}

const STATE: Record<NoticeStatus["status"], string> = {
  open: "We're still looking at it.",
  accepted: "We acted on it.",
  rejected: "We didn't act on it.",
};

function StatusForm() {
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<NoticeStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function look(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    setError(null);
    try {
      setResult(await takedownStatus(reference.trim(), email.trim()));
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "";
      setError(
        code === "not_found" || code.includes("uuid")
          ? "We can't find a report with that reference and email."
          : "Couldn't check this. Try again.",
      );
    }
  }
  return (
    <section className="mt-14 border-t border-border pt-8">
      <h2 className="font-display text-xl font-semibold">Check a report</h2>
      <form onSubmit={look} className="mt-4 flex flex-col gap-4">
        <Field label="Reference" required>
          <TextInput
            value={reference}
            required
            onChange={(e) => setReference(e.target.value)}
          />
        </Field>
        <Field label="Email you used" hint="Leave empty if you gave none">
          <TextInput
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <div>
          <button className={button}>Check</button>
        </div>
      </form>
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
      {result && (
        <div role="status" className="mt-4 text-sm">
          <p className="font-medium">{STATE[result.status]}</p>
          {result.resolution && (
            <p className="mt-1 text-muted-foreground">{result.resolution}</p>
          )}
        </div>
      )}
    </section>
  );
}
