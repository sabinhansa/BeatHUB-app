import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LEGAL_PAGES } from "@/lib/legal-content";
import { BrandLogo } from "./brand-logo";

export function SiteNav() {
  const [open, setOpen] = useState(false);
  const links = [
    { to: "/beta", label: "Beta" },
    { to: "/artists", label: "For Artists" },
    { to: "/producers", label: "For Producers" },
  ] as const;

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/70 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
        <Link to="/" className="flex items-center" aria-label="BeatHub home">
          <BrandLogo />
        </Link>
        <nav className="hidden items-center gap-7 md:flex">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="text-sm text-muted-foreground transition hover:text-foreground"
            >
              {l.label}
            </Link>
          ))}
          <Link
            to="/artists"
            className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Join waitlist
          </Link>
        </nav>
        <button
          className="md:hidden rounded-md border border-border p-2 text-sm"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle menu"
        >
          <span className="block h-0.5 w-5 bg-foreground" />
          <span className="mt-1 block h-0.5 w-5 bg-foreground" />
          <span className="mt-1 block h-0.5 w-5 bg-foreground" />
        </button>
      </div>
      <div
        className={`grid overflow-hidden border-border/60 md:hidden transition-[grid-template-rows,opacity,border-color] duration-300 ease-out ${
          open
            ? "grid-rows-[1fr] opacity-100 border-t"
            : "grid-rows-[0fr] opacity-0 border-transparent"
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <nav className="mx-auto flex max-w-6xl flex-col gap-1 px-5 py-3">
            {links.map((l, i) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setOpen(false)}
                className={`rounded-md px-2 py-2 text-sm text-muted-foreground transition hover:bg-surface hover:text-foreground ${
                  open ? "animate-fade-in" : ""
                }`}
                style={{
                  animationDelay: `${i * 40}ms`,
                  animationFillMode: "backwards",
                }}
              >
                {l.label}
              </Link>
            ))}
            <Link
              to="/artists"
              onClick={() => setOpen(false)}
              className={`mt-2 rounded-full bg-primary px-4 py-2.5 text-center text-sm font-semibold text-primary-foreground ${
                open ? "animate-fade-in" : ""
              }`}
              style={{
                animationDelay: `${links.length * 40}ms`,
                animationFillMode: "backwards",
              }}
            >
              Join waitlist
            </Link>
          </nav>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-border/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <BrandLogo height={20} />
          <span>
            © {new Date().getFullYear()} BeatHub. All rights reserved.
          </span>
        </div>
        <div className="flex gap-5 text-sm text-muted-foreground">
          <Link to="/beta" className="hover:text-foreground">
            Beta
          </Link>
          <Link to="/artists" className="hover:text-foreground">
            Artists
          </Link>
          <Link to="/producers" className="hover:text-foreground">
            Producers
          </Link>
        </div>
      </div>
      <nav
        aria-label="Legal"
        className="mx-auto flex max-w-6xl flex-wrap gap-5 px-5 pb-8 text-sm text-muted-foreground"
      >
        {(["terms", "privacy", "guidelines", "copyright"] as const).map(
          (page) => (
            <Link
              key={page}
              to="/legal/$page"
              params={{ page }}
              className="hover:text-foreground"
            >
              {LEGAL_PAGES[page].title}
            </Link>
          ),
        )}
        <Link to="/legal/takedown" className="hover:text-foreground">
          Report content
        </Link>
      </nav>
    </footer>
  );
}
