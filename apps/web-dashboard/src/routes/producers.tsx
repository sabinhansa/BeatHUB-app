import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { SiteNav, SiteFooter } from "@/components/site-nav";
import { Field, TextInput, TextArea, Select } from "@/components/form-bits";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/producers")({
  head: () => ({
    meta: [
      { title: "Producer Waitlist — BeatHub" },
      {
        name: "description",
        content:
          "Producers: join the BeatHub beta. Get your beats in front of artists who actually record and release.",
      },
      { property: "og:title", content: "Producer Waitlist — BeatHub" },
      {
        property: "og:description",
        content: "Join the BeatHub producer beta.",
      },
    ],
  }),
  component: ProducerWaitlist,
});

function ProducerWaitlist() {
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">(
    "idle",
  );
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("loading");
    setError(null);
    const fd = new FormData(e.currentTarget);
    const beatsRaw = String(fd.get("beta_beat_count") || "").trim();
    const payload = {
      name: String(fd.get("name") || "").trim(),
      email: String(fd.get("email") || "").trim(),
      producer_name: String(fd.get("producer_name") || "").trim(),
      genres: String(fd.get("genres") || "").trim() || null,
      links: String(fd.get("links") || "").trim() || null,
      beta_beat_count: beatsRaw ? Number(beatsRaw) : null,
      sells_beats: fd.get("sells_beats") === "yes",
      current_platforms:
        String(fd.get("current_platforms") || "").trim() || null,
      biggest_problem: String(fd.get("biggest_problem") || "").trim() || null,
    };
    if (!payload.name || !payload.email || !payload.producer_name) {
      setError("Please fill in name, email and producer name.");
      setStatus("error");
      return;
    }
    const { error } = await supabase.from("producer_waitlist").insert(payload);
    if (error) {
      setError(error.message);
      setStatus("error");
      return;
    }
    setStatus("done");
  }

  return (
    <div className="min-h-screen">
      <SiteNav />
      <div className="mx-auto max-w-2xl px-5 py-12 sm:py-16">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
          For Producers
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl">
          Join the producer waitlist
        </h1>
        <p className="mt-3 text-muted-foreground">
          Tell us what you make and where you sell. Beta slots are limited —
          we're starting with producers who can commit beats to the catalog.
        </p>

        {status === "done" ? (
          <div className="mt-8 rounded-2xl border border-primary/40 bg-card p-7 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground text-xl font-bold">
              ✓
            </div>
            <h2 className="mt-4 font-display text-2xl font-bold">
              You're on the list
            </h2>
            <p className="mt-2 text-muted-foreground">
              We'll reach out with onboarding details when producer invites go
              out.
            </p>
            <Link
              to="/"
              className="mt-6 inline-flex rounded-full border border-border px-5 py-2.5 text-sm font-semibold"
            >
              Back to home
            </Link>
          </div>
        ) : (
          <form
            onSubmit={onSubmit}
            className="mt-8 grid gap-4 rounded-2xl border border-border bg-card p-5 sm:p-7"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" required>
                <TextInput name="name" required autoComplete="name" />
              </Field>
              <Field label="Email" required>
                <TextInput
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                />
              </Field>
            </div>
            <Field label="Producer name" required>
              <TextInput name="producer_name" required />
            </Field>
            <Field label="Genres you produce" hint="Comma-separated">
              <TextInput name="genres" placeholder="trap, drill, R&B" />
            </Field>
            <Field label="Links to beat store / socials" hint="One per line">
              <TextArea
                name="links"
                placeholder={
                  "https://beatstars.com/...\nhttps://instagram.com/..."
                }
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Beats you can submit for beta"
                hint="Honest estimate."
              >
                <TextInput
                  name="beta_beat_count"
                  type="number"
                  min={0}
                  placeholder="20"
                />
              </Field>
              <Field label="Do you currently sell beats?">
                <Select name="sells_beats" defaultValue="yes">
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </Select>
              </Field>
            </div>
            <Field label="Main platform you use">
              <TextInput
                name="current_platforms"
                placeholder="BeatStars, Airbit, Traktrain, direct…"
              />
            </Field>
            <Field label="Biggest problem selling beats today?">
              <TextArea
                name="biggest_problem"
                placeholder="What sucks the most right now?"
              />
            </Field>

            {error && <p className="text-sm text-destructive">{error}</p>}
            <button
              type="submit"
              disabled={status === "loading"}
              className="mt-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              {status === "loading" ? "Submitting…" : "Request access"}
            </button>
            <p className="text-xs text-muted-foreground">
              Are you an artist instead?{" "}
              <Link
                to="/artists"
                className="text-primary underline-offset-2 hover:underline"
              >
                Artist waitlist →
              </Link>
            </p>
          </form>
        )}
      </div>
      <SiteFooter />
    </div>
  );
}
