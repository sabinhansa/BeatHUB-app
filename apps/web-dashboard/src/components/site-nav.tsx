import { Link } from "@tanstack/react-router";
import { LEGAL_PAGES } from "@/lib/legal-content";
import { BrandLogo } from "./brand-logo";

export function SiteNav() {
  return (
    <header className="mx-auto flex max-w-6xl px-5 py-4">
      <Link
        to="/"
        className="flex min-h-11 items-center rounded-lg"
        aria-label="BeatHUB home"
      >
        <BrandLogo height={38} />
      </Link>
    </header>
  );
}

const footerLink =
  "inline-flex min-h-11 items-center rounded-md hover:text-foreground";

export function SiteFooter() {
  return (
    <footer className="mx-auto max-w-6xl px-5 py-12 font-medium text-muted-foreground">
      <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
        <Link to="/" className={footerLink}>
          Join the demo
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
      <p className="mt-4">© {new Date().getFullYear()} BeatHUB</p>
    </footer>
  );
}
