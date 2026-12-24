import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { LEGAL_PAGES } from "@/lib/legal-content";
import { BrandLogo } from "./brand-logo";

const LINKS = [
  { to: "/artists", label: "For artists" },
  { to: "/producers", label: "For producers" },
] as const;

/** `cyan` floats over the landing page's cyan field in black. */
export function SiteNav({ tone = "canvas" }: { tone?: "canvas" | "cyan" }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cyan = tone === "cyan";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    const onPress = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPress);
    };
  }, [open]);

  return (
    <header
      className={
        cyan
          ? "absolute inset-x-0 top-0 z-40 text-primary-foreground [--color-ring:var(--color-primary-foreground)]"
          : "sticky top-0 z-40 bg-background"
      }
    >
      <div className="mx-auto flex max-w-[77.5rem] items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <Link
          to="/"
          className="flex min-h-11 items-center rounded-lg"
          aria-label="BeatHUB home"
        >
          <BrandLogo tile={cyan} height={38} />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-2 md:flex">
          {LINKS.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="press flex min-h-11 items-center rounded-full px-4 font-semibold"
            >
              {l.label}
            </Link>
          ))}
          <a
            href="/#questions"
            className="press flex min-h-11 items-center rounded-full px-4 font-semibold"
          >
            Questions
          </a>
        </nav>
        <div ref={menu} className="relative md:hidden">
          <button
            ref={trigger}
            type="button"
            className="press grid size-12 place-items-center rounded-full"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="site-menu"
          >
            <span className="menu-glyph" data-open={open} />
          </button>
          <nav
            id="site-menu"
            aria-label="Main"
            data-open={open}
            className="menu-pop absolute right-0 top-full w-60 rounded-2xl bg-card p-2 text-foreground [--color-ring:var(--color-primary)]"
          >
            {LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center rounded-xl px-4 font-semibold active:bg-surface-elevated"
              >
                {l.label}
              </Link>
            ))}
            <a
              href="/#questions"
              onClick={() => setOpen(false)}
              className="flex min-h-12 items-center rounded-xl px-4 font-semibold active:bg-surface-elevated"
            >
              Questions
            </a>
          </nav>
        </div>
      </div>
    </header>
  );
}

const footerLink =
  "inline-flex min-h-11 items-center rounded-md hover:text-foreground";

export function SiteFooter() {
  return (
    <footer className="mx-auto max-w-[77.5rem] px-5 py-12 font-medium text-muted-foreground sm:px-8">
      <BrandLogo height={32} className="text-foreground" />
      <nav aria-label="Footer" className="mt-6 flex flex-wrap gap-x-6">
        <Link to="/artists" className={footerLink}>
          Artist list
        </Link>
        <Link to="/producers" className={footerLink}>
          Producer list
        </Link>
        {(["terms", "privacy", "guidelines", "copyright"] as const).map(
          (page) => (
            <Link
              key={page}
              to="/legal/$page"
              params={{ page }}
              className={footerLink}
            >
              {LEGAL_PAGES[page].title}
            </Link>
          ),
        )}
        <Link to="/legal/takedown" className={footerLink}>
          Report content
        </Link>
      </nav>
      <p className="mt-6">© {new Date().getFullYear()} BeatHUB</p>
    </footer>
  );
}
