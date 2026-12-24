import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { FeedbackInbox } from "@/components/feedback-inbox";
import { Moderation } from "@/components/moderation";
import { SiteNav, SiteFooter } from "@/components/site-nav";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — BeatHub" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminPage,
});

type Tab =
  | "dashboard"
  | "artists"
  | "producers"
  | "beats"
  | "approved"
  | "invites"
  | "feedback"
  | "moderation";
type WaitlistStatus = "new" | "contacted" | "accepted" | "rejected";

interface ArtistRow {
  id: string;
  created_at: string;
  name: string;
  email: string;
  artist_name: string;
  genre: string | null;
  location: string | null;
  music_links: string | null;
  buys_beats: boolean | null;
  current_platforms: string | null;
  wants_beta: boolean | null;
  notes: string | null;
  status: WaitlistStatus;
  contacted_at: string | null;
}
interface ProducerRow {
  id: string;
  created_at: string;
  name: string;
  email: string;
  producer_name: string;
  genres: string | null;
  links: string | null;
  beta_beat_count: number | null;
  sells_beats: boolean | null;
  current_platforms: string | null;
  biggest_problem: string | null;
  notes: string | null;
  status: WaitlistStatus;
  contacted_at: string | null;
}
interface InviteRow {
  id: string;
  created_at: string;
  email: string;
  role: "artist" | "producer";
  status: "pending" | "sent" | "accepted" | "revoked" | "suspended";
}
interface BeatRow {
  id: string;
  producer_id: string | null;
  title: string;
  description: string | null;
  bpm: number | null;
  musical_key: string | null;
  genre: string | null;
  mood: string | null;
  tags: string[] | null;
  cover_url: string | null;
  preview_url: string | null;
  original_url: string | null;
  price_cents: number | null;
  license_type: string | null;
  status: string | null;
  created_at: string;
}

const APPROVED_STATUSES = new Set(["approved", "published", "live"]);

function AdminPage() {
  const [authState, setAuthState] = useState<
    "loading" | "signed-out" | "not-admin" | "admin"
  >("loading");
  const [email, setEmail] = useState("");
  const [pwd, setPwd] = useState("");
  const [authErr, setAuthErr] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function check() {
      const { data: u } = await supabase.auth.getUser();
      if (!mounted) return;
      if (!u.user) {
        setAuthState("signed-out");
        return;
      }
      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", u.user.id)
        .eq("role", "admin")
        .maybeSingle();
      if (!mounted) return;
      setAuthState(roles ? "admin" : "not-admin");
    }
    check();
    const { data: sub } = supabase.auth.onAuthStateChange((evt) => {
      if (evt === "SIGNED_IN" || evt === "SIGNED_OUT") check();
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setAuthErr(null);
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: pwd,
    });
    if (error) setAuthErr(error.message);
  }

  // Moderating needs a session from an email code (docs/safety.md).
  const [code, setCode] = useState<string | null>(null);
  async function sendCode() {
    setAuthErr(null);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    if (error) setAuthErr(error.message);
    else setCode("");
  }
  async function useCode(e: React.FormEvent) {
    e.preventDefault();
    setAuthErr(null);
    const { error } = await supabase.auth.verifyOtp({
      email,
      token: (code ?? "").trim(),
      type: "email",
    });
    if (error) setAuthErr(error.message);
    else setCode(null);
  }

  return (
    <div className="min-h-screen">
      <SiteNav />
      <div className="mx-auto max-w-6xl px-5 py-10">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold">Admin</h1>
          <span className="rounded-full border border-accent/40 bg-accent/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent">
            Internal beta dashboard
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Not for public use. Waitlist, beat submissions, and invites for the
          BeatHub closed beta.
        </p>

        {authState === "loading" && (
          <p className="mt-8 text-sm text-muted-foreground">Loading…</p>
        )}

        {authState === "signed-out" && code !== null && (
          <form
            onSubmit={useCode}
            className="mt-8 max-w-sm rounded-2xl border border-border bg-card p-6"
          >
            <h2 className="font-display text-lg font-semibold">
              Enter the code
            </h2>
            <label className="mt-4 block text-sm">
              We sent a 6 digit code to {email}
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                className="mt-1 w-full rounded-lg border border-border bg-input/40 px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </label>
            {authErr && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {authErr}
              </p>
            )}
            <button
              type="submit"
              className="mt-4 w-full rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => setCode(null)}
              className="mt-3 w-full text-sm text-muted-foreground"
            >
              Back
            </button>
          </form>
        )}

        {authState === "signed-out" && code === null && (
          <form
            onSubmit={signIn}
            className="mt-8 max-w-sm rounded-2xl border border-border bg-card p-6"
          >
            <h2 className="font-display text-lg font-semibold">Sign in</h2>
            <label className="mt-4 block text-sm">Email</label>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              required
              className="mt-1 w-full rounded-lg border border-border bg-input/40 px-3 py-2 text-sm outline-none focus:border-primary"
            />
            <label className="mt-3 block text-sm">Password</label>
            <input
              value={pwd}
              onChange={(e) => setPwd(e.target.value)}
              type="password"
              required
              className="mt-1 w-full rounded-lg border border-border bg-input/40 px-3 py-2 text-sm outline-none focus:border-primary"
            />
            {authErr && (
              <p className="mt-3 text-sm text-destructive">{authErr}</p>
            )}
            <button
              type="submit"
              className="mt-4 w-full rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              Sign in
            </button>
            <button
              type="button"
              disabled={!email}
              onClick={sendCode}
              className="mt-3 w-full rounded-full border border-border px-4 py-2.5 text-sm disabled:opacity-50"
            >
              Email me a code instead
            </button>
            <p className="mt-3 text-xs text-muted-foreground">
              Need access? Create your account in Supabase Auth and grant
              yourself <code>admin</code> via SQL — see{" "}
              <code>docs/admin-workflow.md</code>.
            </p>
          </form>
        )}

        {authState === "not-admin" && (
          <div className="mt-8 max-w-md rounded-2xl border border-destructive/50 bg-card p-6">
            <h2 className="font-display text-lg font-semibold">
              No admin access
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Your account is signed in but doesn't have the <code>admin</code>{" "}
              role.
            </p>
            <button
              onClick={() => supabase.auth.signOut()}
              className="mt-4 rounded-full border border-border px-4 py-2 text-sm"
            >
              Sign out
            </button>
          </div>
        )}

        {authState === "admin" && <AdminTables />}
      </div>
      <SiteFooter />
    </div>
  );
}

const STATUS_OPTIONS: WaitlistStatus[] = [
  "new",
  "contacted",
  "accepted",
  "rejected",
];

function AdminTables() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [artists, setArtists] = useState<ArtistRow[]>([]);
  const [producers, setProducers] = useState<ProducerRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [beats, setBeats] = useState<BeatRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [genreFilter, setGenreFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | WaitlistStatus>(
    "all",
  );

  async function load() {
    setLoading(true);
    setErr(null);
    const [a, p, i, b] = await Promise.all([
      supabase
        .from("artist_waitlist")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("producer_waitlist")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("beta_invites")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("beats")
        .select("*")
        .order("created_at", { ascending: false }),
    ]);
    if (a.error || p.error || i.error || b.error) {
      setErr((a.error || p.error || i.error || b.error)!.message);
    }
    setArtists((a.data as ArtistRow[]) || []);
    setProducers((p.data as ProducerRow[]) || []);
    setInvites((i.data as InviteRow[]) || []);
    setBeats((b.data as BeatRow[]) || []);
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  async function updateStatus(
    table: "artist_waitlist" | "producer_waitlist",
    id: string,
    status: WaitlistStatus,
  ) {
    const patch: { status: WaitlistStatus; contacted_at?: string | null } = {
      status,
    };
    if (status === "contacted") patch.contacted_at = new Date().toISOString();
    const { error } = await supabase.from(table).update(patch).eq("id", id);
    if (error) {
      setErr(error.message);
      return;
    }
    if (table === "artist_waitlist") {
      setArtists((rows) =>
        rows.map((r) => (r.id === id ? ({ ...r, ...patch } as ArtistRow) : r)),
      );
    } else {
      setProducers((rows) =>
        rows.map((r) =>
          r.id === id ? ({ ...r, ...patch } as ProducerRow) : r,
        ),
      );
    }
  }

  async function inviteFromRow(emailVal: string, role: "artist" | "producer") {
    const { data, error } = await supabase
      .from("beta_invites")
      .insert({ email: emailVal, role, status: "pending" })
      .select()
      .single();
    if (error) {
      setErr(error.message);
      return;
    }
    setInvites((rows) => [data as InviteRow, ...rows]);
  }

  async function updateInviteStatus(id: string, status: InviteRow["status"]) {
    const { error } = await supabase
      .from("beta_invites")
      .update({ status })
      .eq("id", id)
      .select("id")
      .single();
    if (error) {
      setErr(error.message);
      return;
    }
    setInvites((rows) => rows.map((r) => (r.id === id ? { ...r, status } : r)));
  }

  async function updateBeatStatus(id: string, status: string) {
    const { error } = await supabase
      .from("beats")
      .update({ status })
      .eq("id", id);
    if (error) {
      setErr(error.message);
      return;
    }
    setBeats((rows) => rows.map((r) => (r.id === id ? { ...r, status } : r)));
  }

  const allGenres = useMemo(() => {
    const set = new Set<string>();
    if (tab === "artists")
      artists.forEach((r) =>
        r.genre?.split(/[,/]/).forEach((g) => {
          const t = g.trim();
          if (t) set.add(t);
        }),
      );
    if (tab === "producers")
      producers.forEach((r) =>
        r.genres?.split(/[,/]/).forEach((g) => {
          const t = g.trim();
          if (t) set.add(t);
        }),
      );
    if (tab === "beats" || tab === "approved")
      beats.forEach((r) => {
        const t = r.genre?.trim();
        if (t) set.add(t);
      });
    return Array.from(set).sort();
  }, [tab, artists, producers, beats]);

  function filterRows<T extends { status: WaitlistStatus }>(
    rows: T[],
    genreOf: (r: T) => string | null,
  ) {
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (genreFilter) {
        const g = (genreOf(r) || "").toLowerCase();
        if (!g.includes(genreFilter.toLowerCase())) return false;
      }
      return true;
    });
  }

  const filteredArtists = filterRows(artists, (r) => r.genre);
  const filteredProducers = filterRows(producers, (r) => r.genres);

  const approvedBeats = useMemo(
    () => beats.filter((b) => b.status && APPROVED_STATUSES.has(b.status)),
    [beats],
  );
  const filteredBeats = useMemo(
    () =>
      beats.filter(
        (b) =>
          !genreFilter ||
          (b.genre || "").toLowerCase().includes(genreFilter.toLowerCase()),
      ),
    [beats, genreFilter],
  );
  const filteredApproved = useMemo(
    () =>
      approvedBeats.filter(
        (b) =>
          !genreFilter ||
          (b.genre || "").toLowerCase().includes(genreFilter.toLowerCase()),
      ),
    [approvedBeats, genreFilter],
  );

  const tabsList: { id: Tab; label: string; count?: number }[] = [
    { id: "dashboard", label: "Dashboard" },
    { id: "artists", label: "Artists", count: artists.length },
    { id: "producers", label: "Producers", count: producers.length },
    { id: "beats", label: "Beat submissions", count: beats.length },
    { id: "approved", label: "Approved beats", count: approvedBeats.length },
    { id: "invites", label: "Invites", count: invites.length },
    { id: "feedback", label: "Feedback" },
    { id: "moderation", label: "Moderation" },
  ];

  const showFilters =
    tab === "artists" ||
    tab === "producers" ||
    tab === "beats" ||
    tab === "approved";
  const showStatusFilter = tab === "artists" || tab === "producers";

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-full border border-border bg-surface p-1 text-sm">
          {tabsList.map((t) => (
            <TabBtn
              key={t.id}
              active={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.count !== undefined ? ` (${t.count})` : ""}
            </TabBtn>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            onClick={load}
            className="rounded-full border border-border px-4 py-2 text-sm"
          >
            Refresh
          </button>
          <button
            onClick={() => supabase.auth.signOut()}
            className="rounded-full border border-border px-4 py-2 text-sm"
          >
            Sign out
          </button>
        </div>
      </div>

      {showFilters && (
        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface/50 p-3">
          <div className="flex items-center gap-2">
            <label className="text-xs uppercase tracking-wider text-muted-foreground">
              Genre
            </label>
            <input
              list="genre-list"
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              placeholder="any"
              className="w-44 rounded-md border border-border bg-input/40 px-2.5 py-1.5 text-sm outline-none focus:border-primary"
            />
            <datalist id="genre-list">
              {allGenres.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </div>
          {showStatusFilter && (
            <div className="flex items-center gap-2">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as typeof statusFilter)
                }
                className="rounded-md border border-border bg-input/40 px-2.5 py-1.5 text-sm outline-none focus:border-primary"
              >
                <option value="all">All</option>
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          )}
          {(genreFilter || statusFilter !== "all") && (
            <button
              onClick={() => {
                setGenreFilter("");
                setStatusFilter("all");
              }}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Clear filters
            </button>
          )}
          <ExportButtons
            tab={tab}
            artists={filteredArtists}
            producers={filteredProducers}
            beats={filteredBeats}
            approved={filteredApproved}
          />
        </div>
      )}

      {err && <p className="mt-4 text-sm text-destructive">{err}</p>}
      {tab === "feedback" ? (
        <FeedbackInbox onSignOut={() => supabase.auth.signOut()} />
      ) : tab === "moderation" ? (
        <Moderation onSignOut={() => supabase.auth.signOut()} />
      ) : loading ? (
        <p className="mt-6 text-sm text-muted-foreground">Loading…</p>
      ) : tab === "dashboard" ? (
        <DashboardView
          artists={artists}
          producers={producers}
          beats={beats}
          approved={approvedBeats}
          invites={invites}
          onJump={setTab}
        />
      ) : tab === "artists" ? (
        <ArtistTable
          rows={filteredArtists}
          onStatus={(id, s) => updateStatus("artist_waitlist", id, s)}
          onInvite={(email) => inviteFromRow(email, "artist")}
        />
      ) : tab === "producers" ? (
        <ProducerTable
          rows={filteredProducers}
          onStatus={(id, s) => updateStatus("producer_waitlist", id, s)}
          onInvite={(email) => inviteFromRow(email, "producer")}
        />
      ) : tab === "beats" ? (
        <BeatTable rows={filteredBeats} onStatus={updateBeatStatus} />
      ) : tab === "approved" ? (
        <BeatTable
          rows={filteredApproved}
          onStatus={updateBeatStatus}
          approvedView
        />
      ) : (
        <InviteTable rows={invites} onStatus={updateInviteStatus} />
      )}
    </div>
  );
}

// ============ Dashboard ============

function DashboardView({
  artists,
  producers,
  beats,
  approved,
  invites,
  onJump,
}: {
  artists: ArtistRow[];
  producers: ProducerRow[];
  beats: BeatRow[];
  approved: BeatRow[];
  invites: InviteRow[];
  onJump: (t: Tab) => void;
}) {
  const artistsContacted = artists.filter(
    (a) => a.status === "contacted" || a.contacted_at,
  ).length;
  const producersContacted = producers.filter(
    (p) => p.status === "contacted" || p.contacted_at,
  ).length;
  const artistsAccepted = artists.filter((a) => a.status === "accepted").length;
  const producersAccepted = producers.filter(
    (p) => p.status === "accepted",
  ).length;
  const wantsBeta = artists.filter((a) => a.wants_beta).length;

  const topGenres = useMemo(() => {
    const counts = new Map<string, number>();
    const bump = (s: string | null | undefined) => {
      if (!s) return;
      s.split(/[,/]/).forEach((g) => {
        const t = g.trim().toLowerCase();
        if (t) counts.set(t, (counts.get(t) || 0) + 1);
      });
    };
    artists.forEach((a) => bump(a.genre));
    producers.forEach((p) => bump(p.genres));
    beats.forEach((b) => bump(b.genre));
    return Array.from(counts.entries())
      .sort((x, y) => y[1] - x[1])
      .slice(0, 8);
  }, [artists, producers, beats]);

  return (
    <div className="mt-6 space-y-6">
      <section>
        <h2 className="font-display text-lg font-semibold">Waitlist summary</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Metric
            label="Total artists"
            value={artists.length}
            onClick={() => onJump("artists")}
          />
          <Metric
            label="Total producers"
            value={producers.length}
            onClick={() => onJump("producers")}
          />
          <Metric
            label="Beat submissions"
            value={beats.length}
            onClick={() => onJump("beats")}
          />
          <Metric
            label="Approved beats"
            value={approved.length}
            onClick={() => onJump("approved")}
          />
          <Metric label="Producers contacted" value={producersContacted} />
          <Metric label="Artists accepted" value={artistsAccepted} />
          <Metric label="Producers accepted" value={producersAccepted} />
          <Metric
            label="Want mobile beta"
            value={wantsBeta}
            hint={`of ${artists.length} artists`}
          />
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-5">
          <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Top genres
          </h3>
          {topGenres.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No genre data yet.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {topGenres.map(([g, n]) => {
                const max = topGenres[0][1] || 1;
                return (
                  <li key={g} className="text-sm">
                    <div className="flex items-center justify-between">
                      <span className="capitalize">{g}</span>
                      <span className="text-xs text-muted-foreground">{n}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface">
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${(n / max) * 100}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Pipeline
          </h3>
          <dl className="mt-3 space-y-2 text-sm">
            <Row
              label="Artists contacted"
              value={`${artistsContacted} / ${artists.length}`}
            />
            <Row
              label="Artists accepted"
              value={`${artistsAccepted} / ${artists.length}`}
            />
            <Row
              label="Producers contacted"
              value={`${producersContacted} / ${producers.length}`}
            />
            <Row
              label="Producers accepted"
              value={`${producersAccepted} / ${producers.length}`}
            />
            <Row
              label="Invites pending"
              value={invites.filter((i) => i.status === "pending").length}
            />
            <Row
              label="Invites sent"
              value={invites.filter((i) => i.status === "sent").length}
            />
            <Row
              label="Invites accepted"
              value={invites.filter((i) => i.status === "accepted").length}
            />
          </dl>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h3 className="font-display text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Mobile seed data (JSON)
        </h3>
        <p className="mt-2 text-xs text-muted-foreground">
          Copy this into your mobile app's seed/fixtures folder. Includes
          approved beats only — safe to ship.
        </p>
        <SeedJsonBlock approved={approved} />
      </section>
    </div>
  );
}

function Metric({
  label,
  value,
  hint,
  onClick,
}: {
  label: string;
  value: number;
  hint?: string;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <div className="text-xs uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 font-display text-3xl font-bold">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </>
  );
  if (onClick) {
    return (
      <button
        onClick={onClick}
        className="rounded-2xl border border-border bg-card p-4 text-left transition hover:border-primary/50"
      >
        {inner}
      </button>
    );
  }
  return (
    <div className="rounded-2xl border border-border bg-card p-4">{inner}</div>
  );
}

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between border-b border-border/40 pb-1.5 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function SeedJsonBlock({ approved }: { approved: BeatRow[] }) {
  const [copied, setCopied] = useState(false);
  const seed = useMemo(
    () =>
      approved.map((b) => ({
        id: b.id,
        title: b.title,
        bpm: b.bpm,
        key: b.musical_key,
        genre: b.genre,
        mood: b.mood,
        tags: b.tags || [],
        cover_url: b.cover_url,
        preview_url: b.preview_url,
        price_cents: b.price_cents,
        license_type: b.license_type,
      })),
    [approved],
  );
  const json = JSON.stringify(seed, null, 2);
  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* noop */
    }
  }
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {approved.length} beats
        </span>
        <div className="flex gap-2">
          <button
            onClick={copy}
            className="rounded-md border border-border px-3 py-1.5 text-xs hover:border-primary/50"
          >
            {copied ? "Copied!" : "Copy JSON"}
          </button>
          <button
            onClick={() =>
              downloadFile("beats-seed.json", json, "application/json")
            }
            className="rounded-md border border-border px-3 py-1.5 text-xs hover:border-primary/50"
          >
            Download .json
          </button>
        </div>
      </div>
      <pre className="mt-2 max-h-72 overflow-auto rounded-lg border border-border bg-surface/50 p-3 text-[11px] leading-relaxed">
        {json || "[]"}
      </pre>
    </div>
  );
}

// ============ Export helpers ============

function ExportButtons({
  tab,
  artists,
  producers,
  beats,
  approved,
}: {
  tab: Tab;
  artists: ArtistRow[];
  producers: ProducerRow[];
  beats: BeatRow[];
  approved: BeatRow[];
}) {
  const rows: Record<string, unknown>[] = (tab === "artists"
    ? artists
    : tab === "producers"
      ? producers
      : tab === "beats"
        ? beats
        : tab === "approved"
          ? approved
          : []) as unknown as Record<string, unknown>[];
  const filename =
    tab === "artists"
      ? "artists-waitlist"
      : tab === "producers"
        ? "producers-waitlist"
        : tab === "beats"
          ? "beat-submissions"
          : tab === "approved"
            ? "approved-beats"
            : "export";
  if (!rows.length)
    return (
      <span className="ml-auto text-xs text-muted-foreground">
        No rows to export
      </span>
    );
  return (
    <div className="ml-auto flex items-center gap-2">
      <span className="text-xs text-muted-foreground">{rows.length} rows</span>
      <button
        onClick={() => downloadFile(`${filename}.csv`, toCSV(rows), "text/csv")}
        className="rounded-md border border-border px-3 py-1.5 text-xs hover:border-primary/50"
      >
        Export CSV
      </button>
      <button
        onClick={() =>
          downloadFile(
            `${filename}.json`,
            JSON.stringify(rows, null, 2),
            "application/json",
          )
        }
        className="rounded-md border border-border px-3 py-1.5 text-xs hover:border-primary/50"
      >
        Export JSON
      </button>
    </div>
  );
}

function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const keys = Array.from(
    rows.reduce((s, r) => {
      Object.keys(r).forEach((k) => s.add(k));
      return s;
    }, new Set<string>()),
  );
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = Array.isArray(v)
      ? v.join("|")
      : typeof v === "object"
        ? JSON.stringify(v)
        : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [keys.join(",")];
  for (const r of rows)
    lines.push(
      keys.map((k) => esc((r as Record<string, unknown>)[k])).join(","),
    );
  return lines.join("\n");
}

function downloadFile(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ============ Tables ============

function TabBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-4 py-1.5 transition ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
    >
      {children}
    </button>
  );
}

function StatusBadge({ s }: { s: WaitlistStatus }) {
  const cls: Record<WaitlistStatus, string> = {
    new: "bg-surface text-muted-foreground border-border",
    contacted: "bg-accent/15 text-accent border-accent/40",
    accepted: "bg-primary/15 text-primary border-primary/40",
    rejected: "bg-destructive/15 text-destructive border-destructive/40",
  };
  return (
    <span
      className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${cls[s]}`}
    >
      {s}
    </span>
  );
}

function ActionMenu({
  current,
  onStatus,
  onInvite,
}: {
  current: WaitlistStatus;
  onStatus: (s: WaitlistStatus) => void;
  onInvite: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {STATUS_OPTIONS.filter((s) => s !== current).map((s) => (
        <button
          key={s}
          onClick={() => onStatus(s)}
          className="rounded-md border border-border px-2 py-1 text-xs hover:border-primary/60 hover:text-primary"
        >
          {s === "contacted"
            ? "✉ contacted"
            : s === "accepted"
              ? "✓ accept"
              : s === "rejected"
                ? "✕ reject"
                : "↺ new"}
        </button>
      ))}
      <button
        onClick={onInvite}
        className="rounded-md border border-primary/60 bg-primary/10 px-2 py-1 text-xs text-primary hover:bg-primary/20"
      >
        + invite
      </button>
    </div>
  );
}

function ArtistTable({
  rows,
  onStatus,
  onInvite,
}: {
  rows: ArtistRow[];
  onStatus: (id: string, s: WaitlistStatus) => void;
  onInvite: (email: string) => void;
}) {
  if (!rows.length)
    return (
      <p className="mt-6 text-sm text-muted-foreground">
        No matching artist signups.
      </p>
    );
  return (
    <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full min-w-[1100px] text-sm">
        <thead className="bg-surface text-left text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <Th>Date</Th>
            <Th>Artist</Th>
            <Th>Email</Th>
            <Th>Genre</Th>
            <Th>Location</Th>
            <Th>Buys?</Th>
            <Th>Beta?</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-border/60 align-top">
              <Td>{fmt(r.created_at)}</Td>
              <Td className="font-semibold">
                {r.artist_name}
                <div className="text-xs font-normal text-muted-foreground">
                  {r.name}
                </div>
              </Td>
              <Td>
                <a href={`mailto:${r.email}`} className="text-primary">
                  {r.email}
                </a>
              </Td>
              <Td>{r.genre}</Td>
              <Td>{r.location}</Td>
              <Td>{yn(r.buys_beats)}</Td>
              <Td>{yn(r.wants_beta)}</Td>
              <Td>
                <StatusBadge s={r.status} />
              </Td>
              <Td>
                <ActionMenu
                  current={r.status}
                  onStatus={(s) => onStatus(r.id, s)}
                  onInvite={() => onInvite(r.email)}
                />
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProducerTable({
  rows,
  onStatus,
  onInvite,
}: {
  rows: ProducerRow[];
  onStatus: (id: string, s: WaitlistStatus) => void;
  onInvite: (email: string) => void;
}) {
  if (!rows.length)
    return (
      <p className="mt-6 text-sm text-muted-foreground">
        No matching producer signups.
      </p>
    );
  return (
    <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full min-w-[1100px] text-sm">
        <thead className="bg-surface text-left text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <Th>Date</Th>
            <Th>Producer</Th>
            <Th>Email</Th>
            <Th>Genres</Th>
            <Th>Beats</Th>
            <Th>Sells?</Th>
            <Th>Platform</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-border/60 align-top">
              <Td>{fmt(r.created_at)}</Td>
              <Td className="font-semibold">
                {r.producer_name}
                <div className="text-xs font-normal text-muted-foreground">
                  {r.name}
                </div>
              </Td>
              <Td>
                <a href={`mailto:${r.email}`} className="text-primary">
                  {r.email}
                </a>
              </Td>
              <Td>{r.genres}</Td>
              <Td>{r.beta_beat_count ?? "—"}</Td>
              <Td>{yn(r.sells_beats)}</Td>
              <Td>{r.current_platforms}</Td>
              <Td>
                <StatusBadge s={r.status} />
              </Td>
              <Td>
                <ActionMenu
                  current={r.status}
                  onStatus={(s) => onStatus(r.id, s)}
                  onInvite={() => onInvite(r.email)}
                />
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const BEAT_STATUSES = ["pending", "approved", "rejected"] as const;

function BeatTable({
  rows,
  onStatus,
  approvedView,
}: {
  rows: BeatRow[];
  onStatus: (id: string, s: string) => void;
  approvedView?: boolean;
}) {
  if (!rows.length) {
    return (
      <p className="mt-6 text-sm text-muted-foreground">
        {approvedView
          ? "No approved beats yet — approve a submission below."
          : "No beat submissions yet."}
      </p>
    );
  }
  return (
    <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full min-w-[1000px] text-sm">
        <thead className="bg-surface text-left text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <Th>Date</Th>
            <Th>Title</Th>
            <Th>Genre / Mood</Th>
            <Th>BPM / Key</Th>
            <Th>Price</Th>
            <Th>Preview</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-border/60 align-top">
              <Td>{fmt(r.created_at)}</Td>
              <Td className="font-semibold">
                {r.title}
                {r.tags && r.tags.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {r.tags.slice(0, 4).map((t) => (
                      <span
                        key={t}
                        className="rounded-full border border-border bg-surface px-1.5 py-0.5 text-[10px] text-muted-foreground"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </Td>
              <Td>
                {r.genre || "—"}
                <div className="text-xs text-muted-foreground">{r.mood}</div>
              </Td>
              <Td>
                {r.bpm ?? "—"}
                <div className="text-xs text-muted-foreground">
                  {r.musical_key}
                </div>
              </Td>
              <Td>
                {r.price_cents !== null
                  ? `$${(r.price_cents / 100).toFixed(2)}`
                  : "—"}
                <div className="text-xs text-muted-foreground">
                  {r.license_type}
                </div>
              </Td>
              <Td>
                {r.preview_url ? (
                  <a
                    href={r.preview_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary"
                  >
                    listen
                  </a>
                ) : (
                  "—"
                )}
              </Td>
              <Td>
                <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-xs">
                  {r.status || "—"}
                </span>
              </Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  {BEAT_STATUSES.filter((s) => s !== r.status).map((s) => (
                    <button
                      key={s}
                      onClick={() => onStatus(r.id, s)}
                      className="rounded-md border border-border px-2 py-1 text-xs hover:border-primary/60 hover:text-primary"
                    >
                      {s === "approved"
                        ? "✓ approve"
                        : s === "rejected"
                          ? "✕ reject"
                          : "↺ pending"}
                    </button>
                  ))}
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InviteTable({
  rows,
  onStatus,
}: {
  rows: InviteRow[];
  onStatus: (id: string, s: InviteRow["status"]) => void;
}) {
  if (!rows.length)
    return (
      <p className="mt-6 text-sm text-muted-foreground">
        No beta invites yet. Use “+ invite” on a waitlist row.
      </p>
    );
  return (
    <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card">
      <table className="w-full min-w-[700px] text-sm">
        <thead className="bg-surface text-left text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <Th>Date</Th>
            <Th>Email</Th>
            <Th>Role</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-border/60">
              <Td>{fmt(r.created_at)}</Td>
              <Td>
                <a href={`mailto:${r.email}`} className="text-primary">
                  {r.email}
                </a>
              </Td>
              <Td>
                <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-xs uppercase tracking-wider">
                  {r.role}
                </span>
              </Td>
              <Td>{r.status}</Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  {r.status === "revoked" || r.status === "suspended" ? (
                    <button
                      onClick={() => onStatus(r.id, "pending")}
                      className="rounded-md border border-border px-2 py-1 text-xs hover:border-primary/60 hover:text-primary"
                    >
                      Restore access
                    </button>
                  ) : (
                    <>
                      {(["pending", "sent", "accepted"] as const)
                        .filter((s) => s !== r.status)
                        .map((s) => (
                          <button
                            key={s}
                            onClick={() => onStatus(r.id, s)}
                            className="rounded-md border border-border px-2 py-1 text-xs hover:border-primary/60 hover:text-primary"
                          >
                            {s}
                          </button>
                        ))}
                      <button
                        onClick={() => onStatus(r.id, "suspended")}
                        className="rounded-md border border-destructive/40 px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
                      >
                        Suspend access
                      </button>
                      <button
                        onClick={() => onStatus(r.id, "revoked")}
                        className="rounded-md border border-destructive/40 px-2 py-1 text-xs text-destructive hover:bg-destructive/10"
                      >
                        Revoke access
                      </button>
                    </>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="px-3 py-2.5 font-medium">{children}</th>;
}
function Td({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <td className={`px-3 py-2.5 ${className}`}>{children}</td>;
}
function yn(v: boolean | null) {
  return v === null ? "—" : v ? "Yes" : "No";
}
function fmt(s: string) {
  return new Date(s).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
