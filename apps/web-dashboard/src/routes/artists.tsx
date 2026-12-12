import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { SiteNav, SiteFooter } from "@/components/site-nav";
import { Field, TextInput, TextArea, Select } from "@/components/form-bits";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/artists")({
  head: () => ({
    meta: [
      { title: "Artist Waitlist — BeatHub" },
      {
        name: "description",
        content:
          "Sign up to be one of the first artists in the BeatHub beta. Swipe beats, record demos, license instantly.",
      },
      { property: "og:title", content: "Artist Waitlist — BeatHub" },
      { property: "og:description", content: "Join the BeatHub artist beta." },
    ],
  }),
  component: ArtistWaitlist,
});

function ArtistWaitlist() {
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">(
    "idle",
  );
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("loading");
    setError(null);
    const fd = new FormData(e.currentTarget);
    const payload = {
      name: String(fd.get("name") || "").trim(),
      email: String(fd.get("email") || "").trim(),
      artist_name: String(fd.get("artist_name") || "").trim(),
      genre: String(fd.get("genre") || "").trim() || null,
      location: String(fd.get("location") || "").trim() || null,
      music_links: String(fd.get("music_links") || "").trim() || null,
      buys_beats: fd.get("buys_beats") === "yes",
      current_platforms:
        String(fd.get("current_platforms") || "").trim() || null,
      wants_beta: fd.get("wants_beta") === "yes",
    };
    if (!payload.name || !payload.email || !payload.artist_name) {
      setError("Please fill in name, email and artist name.");
      setStatus("error");
      return;
    }
    const { error } = await supabase.from("artist_waitlist").insert(payload);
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
          For Artists
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl">
          Join the artist waitlist
        </h1>
        <p className="mt-3 text-muted-foreground">
          Tell us about your sound. We're inviting artists who write toplines,
          record demos often, and want a faster way to find heat.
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
              We'll email you when artist invites go out.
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
            <Field label="Artist name" required>
              <TextInput name="artist_name" required />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Main genre">
                <TextInput
                  name="genre"
                  placeholder="hip-hop, R&B, afrobeats…"
                />
              </Field>
              <Field label="City / Country">
                <TextInput name="location" placeholder="London, UK" />
              </Field>
            </div>
            <Field
              label="Links to your music / socials"
              hint="One per line — Spotify, IG, TikTok, SoundCloud…"
            >
              <TextArea
                name="music_links"
                placeholder={
                  "https://instagram.com/...\nhttps://open.spotify.com/..."
                }
              />
            </Field>
            <Field label="Do you currently buy beats?">
              <Select name="buys_beats" defaultValue="yes">
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </Select>
            </Field>
            <Field
              label="What platforms do you use?"
              hint="BeatStars, Airbit, YouTube tags, direct…"
            >
              <TextInput name="current_platforms" />
            </Field>
            <Field label="Would you test a mobile beta?">
              <Select name="wants_beta" defaultValue="yes">
                <option value="yes">Yes, definitely</option>
                <option value="no">Not right now</option>
              </Select>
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
              Are you a producer instead?{" "}
              <Link
                to="/producers"
                className="text-primary underline-offset-2 hover:underline"
              >
                Producer waitlist →
              </Link>
            </p>
          </form>
        )}
      </div>
      <SiteFooter />
    </div>
  );
}
