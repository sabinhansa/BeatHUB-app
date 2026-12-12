import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteNav, SiteFooter } from "@/components/site-nav";

export const Route = createFileRoute("/beta")({
  head: () => ({
    meta: [
      { title: "MVP Beta — BeatHub" },
      {
        name: "description",
        content:
          "What's in the BeatHub MVP beta: scope, who it's for, the timeline, and what we're testing first.",
      },
      { property: "og:title", content: "MVP Beta — BeatHub" },
      {
        property: "og:description",
        content: "What's in the BeatHub MVP beta.",
      },
    ],
  }),
  component: BetaPage,
});

function BetaPage() {
  return (
    <div className="min-h-screen">
      <SiteNav />
      <div className="mx-auto max-w-3xl px-5 py-12 sm:py-16">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
          MVP Beta
        </p>
        <h1 className="mt-3 font-display text-4xl font-bold sm:text-5xl">
          A small, focused first build.
        </h1>
        <p className="mt-4 text-lg text-muted-foreground">
          We're not building a marketplace clone. The MVP tests one thing: does
          swipe-based discovery + instant in-app recording change how artists
          pick beats?
        </p>

        <Section title="Who's in the beta">
          <Bullet>~50 artists who write toplines and release regularly.</Bullet>
          <Bullet>
            ~25 producers who can commit at least 5 beats to the catalog.
          </Bullet>
          <Bullet>Invite-only. Hand-picked from the waitlist.</Bullet>
        </Section>

        <Section title="What's in v1">
          <Bullet>iOS app with swipe-feed discovery.</Bullet>
          <Bullet>In-app voice recorder with a beat preview behind it.</Bullet>
          <Bullet>Save / share recorded demos.</Bullet>
          <Bullet>
            Producer web upload portal (cover, preview, tags, BPM, key).
          </Bullet>
          <Bullet>
            Basic analytics for producers: plays, saves, demo count.
          </Bullet>
        </Section>

        <Section title="What's NOT in v1">
          <Bullet>
            Full licensing & payouts (manual for now — we facilitate).
          </Bullet>
          <Bullet>Stem delivery automation.</Bullet>
          <Bullet>Public profiles, comments, social graph.</Bullet>
          <Bullet>Android app (web fallback only).</Bullet>
        </Section>

        <Section title="Timeline">
          <Bullet>
            <b>Now →</b> Waitlist open. Producer onboarding calls.
          </Bullet>
          <Bullet>
            <b>~6 weeks →</b> Closed alpha with producers seeding beats.
          </Bullet>
          <Bullet>
            <b>~10 weeks →</b> Artist invites in waves of 10.
          </Bullet>
        </Section>

        <Section title="What we're measuring">
          <Bullet>Time from app-open to first saved beat.</Bullet>
          <Bullet>% of sessions that include a recording.</Bullet>
          <Bullet>Producer retention week-over-week.</Bullet>
          <Bullet>Demo → license intent rate.</Bullet>
        </Section>

        <div className="mt-12 flex flex-col gap-3 sm:flex-row">
          <Link
            to="/artists"
            className="rounded-full bg-primary px-5 py-3 text-center text-sm font-semibold text-primary-foreground"
          >
            Artist waitlist
          </Link>
          <Link
            to="/producers"
            className="rounded-full border border-border px-5 py-3 text-center text-sm font-semibold"
          >
            Producer waitlist
          </Link>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-10">
      <h2 className="font-display text-xl font-bold">{title}</h2>
      <ul className="mt-3 space-y-2">{children}</ul>
    </div>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3 text-sm text-muted-foreground">
      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
      <span>{children}</span>
    </li>
  );
}
