import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteNav, SiteFooter } from "@/components/site-nav";
import { BrandLogo } from "@/components/brand-logo";
import { useState, useEffect, useRef } from "react";
import {
  motion,
  useScroll,
  useTransform,
  useInView,
  AnimatePresence,
  type Variants,
} from "motion/react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "BeatHub — Swipe beats. Record demos. License instantly." },
      {
        name: "description",
        content:
          "BeatHub is a mobile-first beat discovery platform. Artists swipe through beats, record demos in seconds, and license instantly from producers.",
      },
      {
        property: "og:title",
        content: "BeatHub — Swipe beats. Record demos. License instantly.",
      },
      {
        property: "og:description",
        content: "Mobile-first beat discovery for artists and producers.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen overflow-x-hidden">
      <SiteNav />
      <Hero />
      <Problems />
      <HowItWorks />
      <BetaInvite />
      <ProducerCTA />
      <ArtistCTA />
      <FAQ />
      <SiteFooter />
    </div>
  );
}

// Reusable scroll-reveal wrapper
function Reveal({
  children,
  delay = 0,
  y = 30,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-80px" });
  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.7, delay, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function Hero() {
  const { scrollY } = useScroll();
  const blobY = useTransform(scrollY, [0, 600], [0, 200]);
  const blob2Y = useTransform(scrollY, [0, 600], [0, -150]);
  const titleY = useTransform(scrollY, [0, 400], [0, -60]);

  const container: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: 0.08, delayChildren: 0.1 } },
  };
  const item: Variants = {
    hidden: { opacity: 0, y: 24 },
    show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: "easeOut" } },
  };

  return (
    <section className="relative overflow-hidden">
      {/* Animated background blobs */}
      <motion.div
        style={{ y: blobY }}
        className="pointer-events-none absolute -top-32 -left-32 h-[28rem] w-[28rem] rounded-full bg-primary/20 blur-3xl"
        animate={{ scale: [1, 1.15, 1], opacity: [0.5, 0.8, 0.5] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        style={{ y: blob2Y }}
        className="pointer-events-none absolute top-20 -right-32 h-[24rem] w-[24rem] rounded-full bg-accent/20 blur-3xl"
        animate={{ scale: [1, 1.2, 1], opacity: [0.4, 0.7, 0.4] }}
        transition={{
          duration: 10,
          repeat: Infinity,
          ease: "easeInOut",
          delay: 1,
        }}
      />

      <div className="relative mx-auto grid max-w-6xl gap-12 px-5 pt-16 pb-20 sm:pt-24 sm:pb-28 md:grid-cols-[1.2fr_1fr] md:items-center">
        <motion.div
          variants={container}
          initial="hidden"
          animate="show"
          style={{ y: titleY }}
        >
          <motion.div variants={item} className="mb-6">
            <BrandLogo height={56} />
          </motion.div>
          <motion.div
            variants={item}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted-foreground"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
            Beta opening soon
          </motion.div>
          <h1 className="mt-5 font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl md:text-7xl">
            <motion.span variants={item} className="block text-gradient">
              Swipe beats.
            </motion.span>
            <motion.span variants={item} className="block">
              Record demos.
            </motion.span>
            <motion.span variants={item} className="block">
              License instantly.
            </motion.span>
          </h1>
          <motion.p
            variants={item}
            className="mt-6 max-w-xl text-base text-muted-foreground sm:text-lg"
          >
            BeatHub is the mobile-first marketplace where artists discover beats
            by feel — not search — and producers reach the artists who actually
            finish songs.
          </motion.p>
          <motion.div
            variants={item}
            className="mt-8 flex flex-col gap-3 sm:flex-row"
          >
            <Link
              to="/artists"
              className="rounded-full bg-primary px-6 py-3 text-center text-sm font-semibold text-primary-foreground glow-neon transition-transform hover:scale-[1.03] hover:opacity-95"
            >
              I'm an artist →
            </Link>
            <Link
              to="/producers"
              className="rounded-full border border-border bg-surface px-6 py-3 text-center text-sm font-semibold transition-all hover:border-primary/60 hover:scale-[1.03]"
            >
              I'm a producer →
            </Link>
          </motion.div>
          <motion.div
            variants={item}
            className="mt-12 grid max-w-md grid-cols-3 gap-4"
          >
            {[
              { k: "30s", v: "to find a beat" },
              { k: "1 tap", v: "to record" },
              { k: "0%", v: "licensing friction" },
            ].map((s) => (
              <motion.div
                whileHover={{ y: -4, scale: 1.04 }}
                key={s.v}
                className="rounded-xl border border-border bg-surface/60 p-3"
              >
                <div className="font-display text-xl font-bold text-primary">
                  {s.k}
                </div>
                <div className="text-xs text-muted-foreground">{s.v}</div>
              </motion.div>
            ))}
          </motion.div>
        </motion.div>

        {/* Animated phone mockup */}
        <motion.div
          initial={{ opacity: 0, x: 60, rotate: 6 }}
          animate={{ opacity: 1, x: 0, rotate: 0 }}
          transition={{ duration: 1, delay: 0.3, ease: "easeOut" }}
          className="hidden md:block"
        >
          <PhoneSwipeMockup />
        </motion.div>
      </div>
    </section>
  );
}

// --- Animated phone mockup: TikTok-style beat preview ---
const BEATS = [
  {
    title: "Midnight Drive",
    handle: "@synthwave_king",
    bpm: 118,
    key: "A minor",
    genre: "Synthwave",
    mood: "Energetic",
    tags: ["retro", "neon", "driving"],
    hue: 280,
    accent: 220,
  },
  {
    title: "Velvet Static",
    handle: "@kaiyo",
    bpm: 128,
    key: "C major",
    genre: "R&B",
    mood: "Lush",
    tags: ["smooth", "808", "latenight"],
    hue: 320,
    accent: 280,
  },
  {
    title: "Boulevard 95",
    handle: "@lo.tape",
    bpm: 90,
    key: "A minor",
    genre: "G-Funk",
    mood: "Cruise",
    tags: ["west", "vintage", "summer"],
    hue: 35,
    accent: 15,
  },
  {
    title: "Glasshouse",
    handle: "@noor",
    bpm: 160,
    key: "D minor",
    genre: "Jersey Club",
    mood: "Hype",
    tags: ["club", "bounce", "dark"],
    hue: 200,
    accent: 145,
  },
];

function PhoneSwipeMockup() {
  const [i, setI] = useState(0);
  const [liked, setLiked] = useState(false);
  useEffect(() => {
    const t = setInterval(() => {
      setI((p) => (p + 1) % BEATS.length);
      setLiked(false);
    }, 3600);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => setLiked(true), 2200);
    return () => clearTimeout(t);
  }, [i]);

  const b = BEATS[i];

  return (
    <div className="relative mx-auto aspect-[9/19] w-[280px]">
      {/* Glow */}
      <div className="absolute inset-0 -z-10 rounded-[3rem] bg-gradient-to-br from-primary/30 to-accent/30 blur-2xl" />
      {/* Phone frame */}
      <div className="relative h-full w-full overflow-hidden rounded-[2.5rem] border-[10px] border-neutral-900 bg-black shadow-2xl">
        {/* Notch */}
        <div className="absolute left-1/2 top-2 z-20 h-5 w-24 -translate-x-1/2 rounded-full bg-neutral-900" />
        {/* Screen */}
        <div
          className="relative flex h-full w-full flex-col"
          style={{ background: "oklch(0.13 0.02 280)" }}
        >
          {/* Status bar */}
          <div className="flex items-center justify-between px-5 pt-8 pb-2 text-[10px] text-white/60">
            <span>9:41</span>
            <span>●●●</span>
          </div>

          {/* Video preview area */}
          <div className="relative mx-3 mt-1 aspect-[4/5] overflow-hidden rounded-xl">
            <AnimatePresence mode="wait">
              <motion.div
                key={b.title}
                initial={{ opacity: 0, scale: 1.05 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.5 }}
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(135deg, oklch(0.35 0.18 ${b.hue}), oklch(0.18 0.08 ${b.accent}))`,
                }}
              >
                {/* Animated grain / scanlines */}
                <div
                  className="absolute inset-0 opacity-30"
                  style={{
                    background:
                      "repeating-linear-gradient(0deg, transparent 0 2px, rgba(255,255,255,.05) 2px 3px)",
                  }}
                />
                <motion.div
                  className="absolute inset-0"
                  animate={{
                    background: [
                      `radial-gradient(circle at 20% 30%, oklch(0.6 0.2 ${b.accent} / 0.5), transparent 50%)`,
                      `radial-gradient(circle at 80% 60%, oklch(0.6 0.2 ${b.accent} / 0.5), transparent 50%)`,
                      `radial-gradient(circle at 20% 30%, oklch(0.6 0.2 ${b.accent} / 0.5), transparent 50%)`,
                    ],
                  }}
                  transition={{ duration: 4, repeat: Infinity }}
                />
              </motion.div>
            </AnimatePresence>

            {/* Play button overlay */}
            <motion.div
              className="absolute inset-0 grid place-items-center"
              animate={{ scale: [1, 1.08, 1] }}
              transition={{ duration: 2, repeat: Infinity }}
            >
              <div className="grid h-12 w-12 place-items-center rounded-full border-2 border-white/90 bg-black/30 backdrop-blur-sm">
                <span className="ml-0.5 text-white text-sm">▶</span>
              </div>
            </motion.div>

            {/* Waveform at bottom of video */}
            <div className="absolute inset-x-3 bottom-2 flex items-end gap-[2px] h-8">
              {Array.from({ length: 42 }).map((_, k) => (
                <motion.span
                  key={`${b.title}-${k}`}
                  className="flex-1 rounded-sm bg-white/80"
                  animate={{
                    height: [
                      `${15 + ((k * 37) % 70)}%`,
                      `${20 + ((k * 53) % 75)}%`,
                      `${15 + ((k * 37) % 70)}%`,
                    ],
                  }}
                  transition={{
                    duration: 0.6 + (k % 5) * 0.1,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }}
                />
              ))}
            </div>
          </div>

          {/* Meta block */}
          <div className="mx-3 mt-3 flex-1">
            <AnimatePresence mode="wait">
              <motion.div
                key={b.title}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.4 }}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-display text-base font-bold leading-tight text-white">
                      {b.title}
                    </div>
                    <div className="text-[11px] font-medium text-primary">
                      {b.handle}
                    </div>
                  </div>
                  <motion.div
                    animate={liked ? { scale: [1, 1.4, 1] } : {}}
                    transition={{ duration: 0.5 }}
                    className="grid h-8 w-8 place-items-center rounded-full bg-white/5"
                  >
                    <span className={liked ? "text-rose-500" : "text-white/40"}>
                      ♥
                    </span>
                  </motion.div>
                </div>

                {/* Chip rows */}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-white/8 px-2 py-0.5 text-[9px] text-white/85">
                    {b.bpm} BPM
                  </span>
                  <span className="rounded-full bg-white/8 px-2 py-0.5 text-[9px] text-white/85">
                    {b.key}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[9px] font-medium text-primary">
                    ♪ {b.genre}
                  </span>
                  <span className="rounded-full bg-white/8 px-2 py-0.5 text-[9px] text-white/85">
                    {b.mood}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {b.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-full bg-white/5 px-1.5 py-0.5 text-[9px] text-white/60"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Action buttons */}
          <div className="mx-3 mb-2 grid grid-cols-3 gap-1.5">
            <motion.div
              animate={{
                boxShadow: [
                  "0 0 0 0 oklch(0.78 0.19 145 / 0.6)",
                  "0 0 0 10px oklch(0.78 0.19 145 / 0)",
                ],
              }}
              transition={{ duration: 2, repeat: Infinity }}
              className="flex items-center justify-center gap-1 rounded-lg bg-primary py-1.5 text-[10px] font-semibold text-primary-foreground"
            >
              ▶ Play
            </motion.div>
            <div className="flex items-center justify-center gap-1 rounded-lg bg-white/8 py-1.5 text-[10px] font-medium text-white/85">
              <span className="text-primary">●</span> Record
            </div>
            <div className="flex items-center justify-center gap-1 rounded-lg bg-white/8 py-1.5 text-[10px] font-medium text-white/85">
              ↓ Preview
            </div>
          </div>

          {/* Bottom nav */}
          <div className="mt-auto flex items-center justify-around border-t border-white/10 px-3 pt-2 pb-3">
            <div className="flex flex-col items-center gap-0.5 text-primary">
              <span className="text-sm">⌂</span>
              <span className="text-[8px]">Feed</span>
            </div>
            <div className="flex flex-col items-center gap-0.5 text-white/40">
              <span className="text-sm">♥</span>
              <span className="text-[8px]">Saved</span>
            </div>
            <div className="flex flex-col items-center gap-0.5 text-white/40">
              <span className="text-sm">◉</span>
              <span className="text-[8px]">Profile</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Producer dashboard mockup ---
function ProducerDashboardMockup() {
  const [bars, setBars] = useState<number[]>(
    Array.from({ length: 7 }, () => 30 + Math.random() * 60),
  );
  useEffect(() => {
    const t = setInterval(
      () => setBars(Array.from({ length: 7 }, () => 30 + Math.random() * 60)),
      1600,
    );
    return () => clearInterval(t);
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-surface-elevated to-surface p-5">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
            Producer Studio
          </div>
          <div className="font-display text-lg font-bold">This week</div>
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/20 text-primary">
          ↑
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="rounded-xl border border-border bg-card/60 p-3"
        >
          <div className="text-[10px] text-muted-foreground">Plays</div>
          <AnimatedNumber
            value={12480}
            className="font-display text-xl font-bold text-primary"
          />
        </motion.div>
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: 0.1 }}
          className="rounded-xl border border-border bg-card/60 p-3"
        >
          <div className="text-[10px] text-muted-foreground">Licenses</div>
          <AnimatedNumber
            value={37}
            className="font-display text-xl font-bold text-accent"
          />
        </motion.div>
      </div>

      {/* Live chart */}
      <div className="mt-4 rounded-xl border border-border bg-card/60 p-3">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[10px] text-muted-foreground">
            Live plays · last hour
          </div>
          <span className="flex items-center gap-1 text-[10px] text-primary">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
            live
          </span>
        </div>
        <div className="flex h-20 items-end gap-2">
          {bars.map((h, k) => (
            <motion.div
              key={k}
              className="flex-1 rounded-md bg-gradient-to-t from-primary to-accent"
              animate={{ height: `${h}%` }}
              transition={{ duration: 0.8, ease: "easeOut" }}
            />
          ))}
        </div>
      </div>

      {/* Recent activity */}
      <div className="mt-3 space-y-1.5">
        {[
          { who: "@yara.wav", action: "recorded on", beat: "Midnight Drift" },
          { who: "@kobi", action: "licensed", beat: "Velvet Static" },
        ].map((r, idx) => (
          <motion.div
            key={r.beat}
            initial={{ opacity: 0, x: -10 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2 + idx * 0.1 }}
            className="flex items-center gap-2 rounded-lg bg-card/60 px-2.5 py-1.5 text-[11px]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            <span className="text-foreground">{r.who}</span>
            <span className="text-muted-foreground">{r.action}</span>
            <span className="ml-auto truncate text-primary">{r.beat}</span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function AnimatedNumber({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const [n, setN] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true });
  useEffect(() => {
    if (!inView) return;
    const start = performance.now();
    const dur = 1400;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      setN(Math.floor(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, value]);
  return (
    <div ref={ref} className={className}>
      {n.toLocaleString()}
    </div>
  );
}

function Problems() {
  return (
    <section className="border-y border-border/60 bg-surface/30">
      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-16 md:grid-cols-2 md:py-24">
        <Reveal>
          <ProblemCard
            tag="For Artists"
            title="Beat shopping is a chore."
            points={[
              "Endless YouTube tabs, wonky tag links, sketchy DMs.",
              "No way to actually *try* a beat with your voice before buying.",
              "Licensing terms hidden behind 14 PDFs.",
            ]}
          />
        </Reveal>
        <Reveal delay={0.15}>
          <ProblemCard
            tag="For Producers"
            title="You make heat. Nobody hears it."
            points={[
              "BeatStars is saturated. Instagram is a slot machine.",
              "Most “leases” are tire-kickers who never release.",
              "You can't tell which artist is serious until it's too late.",
            ]}
          />
        </Reveal>
      </div>
    </section>
  );
}

function ProblemCard({
  tag,
  title,
  points,
}: {
  tag: string;
  title: string;
  points: string[];
}) {
  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ type: "spring", stiffness: 200, damping: 20 }}
      className="h-full rounded-2xl border border-border bg-card p-6 sm:p-8"
    >
      <div className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
        {tag}
      </div>
      <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
        {title}
      </h2>
      <ul className="mt-5 space-y-3">
        {points.map((p, idx) => (
          <motion.li
            key={p}
            initial={{ opacity: 0, x: -10 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: idx * 0.1 }}
            className="flex gap-3 text-sm text-muted-foreground"
          >
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            <span>{p}</span>
          </motion.li>
        ))}
      </ul>
    </motion.div>
  );
}

function HowItWorks() {
  const steps = [
    {
      n: "01",
      t: "Producers upload",
      d: "Drop your beat with cover art, tags, BPM and key. We handle previews automatically.",
    },
    {
      n: "02",
      t: "Artists swipe",
      d: "TikTok-style feed of beats matched to your vibe. Tap to save. Hold to preview.",
    },
    {
      n: "03",
      t: "Record on top",
      d: "Hit record straight in the app. Lay down hooks and demos against the beat.",
    },
    {
      n: "04",
      t: "License instantly",
      d: "Love it? One tap to license. Stems delivered, contract signed, producer paid.",
    },
  ];
  return (
    <section className="mx-auto max-w-6xl px-5 py-20">
      <Reveal>
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
            How it works
          </p>
          <h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl">
            From scroll to song in minutes.
          </h2>
        </div>
      </Reveal>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, idx) => (
          <Reveal key={s.n} delay={idx * 0.1} y={40}>
            <motion.div
              whileHover={{ y: -6, rotate: -1 }}
              transition={{ type: "spring", stiffness: 200, damping: 18 }}
              className="relative h-full overflow-hidden rounded-2xl border border-border bg-card p-6"
            >
              <div className="font-display text-5xl font-bold text-primary/20">
                {s.n}
              </div>
              <h3 className="mt-2 font-display text-lg font-semibold">{s.t}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.d}</p>
              <motion.div
                className="absolute -right-10 -bottom-10 h-32 w-32 rounded-full bg-primary/10 blur-2xl"
                animate={{ scale: [1, 1.3, 1] }}
                transition={{ duration: 4, repeat: Infinity, delay: idx * 0.4 }}
              />
            </motion.div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function BetaInvite() {
  return (
    <section className="mx-auto max-w-6xl px-5">
      <Reveal y={50}>
        <div className="relative overflow-hidden rounded-3xl border border-primary/30 bg-gradient-to-br from-surface to-surface-elevated p-8 sm:p-12">
          <motion.div
            className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-primary/20 blur-3xl"
            animate={{ scale: [1, 1.3, 1], opacity: [0.5, 0.9, 0.5] }}
            transition={{ duration: 6, repeat: Infinity }}
          />
          <div className="relative max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
              MVP Beta — Q1
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl">
              A small, hand-picked beta.
            </h2>
            <p className="mt-4 text-muted-foreground">
              We're inviting ~50 artists and ~25 producers into the first
              private beta. iOS first, web companion for producers.
            </p>
            <Link
              to="/beta"
              className="mt-6 inline-flex rounded-full border border-primary/60 px-5 py-2.5 text-sm font-semibold transition-all hover:bg-primary hover:text-primary-foreground hover:scale-105"
            >
              What's in the beta →
            </Link>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function ProducerCTA() {
  return (
    <CTABlock
      tag="For Producers"
      title="Get your beats in front of artists who actually record."
      blurb="No more bidding wars on a 50¢ lease. Submit beats, see who's recording on them in real time, and price your licenses."
      to="/producers"
      cta="Join the producer waitlist"
      visual="producer"
    />
  );
}

function ArtistCTA() {
  return (
    <CTABlock
      tag="For Artists"
      title="Find your next song in 30 seconds."
      blurb="Swipe a curated feed of beats. Record your hook right there. License it if it slaps. All from your phone."
      to="/artists"
      cta="Join the artist waitlist"
      flip
      visual="artist"
    />
  );
}

function CTABlock({
  tag,
  title,
  blurb,
  to,
  cta,
  flip,
  visual,
}: {
  tag: string;
  title: string;
  blurb: string;
  to: "/artists" | "/producers";
  cta: string;
  flip?: boolean;
  visual: "artist" | "producer";
}) {
  return (
    <section className="mx-auto max-w-6xl px-5 py-12">
      <Reveal y={50}>
        <div
          className={`grid items-center gap-8 rounded-3xl border border-border bg-card p-6 sm:p-10 md:grid-cols-[1.2fr_1fr] ${flip ? "md:grid-flow-dense" : ""}`}
        >
          <div className={flip ? "md:col-start-2" : ""}>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
              {tag}
            </p>
            <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
              {title}
            </h2>
            <p className="mt-3 text-muted-foreground">{blurb}</p>
            <Link
              to={to}
              className="mt-6 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-transform hover:scale-105"
            >
              {cta}
            </Link>
          </div>
          <div
            className={`${flip ? "md:col-start-1" : ""} flex items-center justify-center`}
          >
            {visual === "artist" ? (
              <div className="w-full max-w-[260px]">
                <PhoneSwipeMockup />
              </div>
            ) : (
              <div className="aspect-[4/5] w-full max-w-sm">
                <ProducerDashboardMockup />
              </div>
            )}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function FAQ() {
  const items = [
    {
      q: "Is this only for hip-hop?",
      a: "No. We're launching with hip-hop, R&B, Afrobeats and pop — but any genre with topline-style writing fits.",
    },
    {
      q: "When does the beta open?",
      a: "We're aiming for Q1. Invites go out in waves, starting with the most engaged waitlist signups.",
    },
    {
      q: "Is there a cost?",
      a: "The beta is free for both sides. Licenses go through BeatHub at producer-set pricing — we take a small platform fee.",
    },
    {
      q: "Can I use my own DAW?",
      a: "Yes. The in-app recorder is for fast demos. You'll get stems delivered when you license a beat for full production.",
    },
    {
      q: "Who owns the recording I make in-app?",
      a: "You do. The producer owns the beat; licensing terms govern release rights. We don't claim anything.",
    },
  ];
  return (
    <section className="mx-auto max-w-3xl px-5 py-20">
      <Reveal>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
          FAQ
        </p>
        <h2 className="mt-3 font-display text-3xl font-bold sm:text-4xl">
          Quick answers.
        </h2>
      </Reveal>
      <div className="mt-8 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {items.map((it, idx) => (
          <Reveal key={it.q} delay={idx * 0.05} y={20}>
            <FaqRow q={it.q} a={it.a} />
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function FaqRow({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      onClick={() => setOpen((v) => !v)}
      className="block w-full px-5 py-4 text-left transition-colors hover:bg-surface/40"
    >
      <div className="flex items-center justify-between gap-4">
        <span className="font-medium">{q}</span>
        <motion.span
          animate={{ rotate: open ? 45 : 0 }}
          className="text-primary"
        >
          +
        </motion.span>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.p
            initial={{ height: 0, opacity: 0, marginTop: 0 }}
            animate={{ height: "auto", opacity: 1, marginTop: 8 }}
            exit={{ height: 0, opacity: 0, marginTop: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden text-sm text-muted-foreground"
          >
            {a}
          </motion.p>
        )}
      </AnimatePresence>
    </button>
  );
}
