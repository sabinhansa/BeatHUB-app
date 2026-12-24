import { createFileRoute, Link, notFound } from "@tanstack/react-router";

import { SiteFooter, SiteNav } from "@/components/site-nav";
import {
  LEGAL_PAGES,
  LEGAL_REVIEWED,
  LEGAL_VERSION,
  type LegalPageName,
} from "@/lib/legal-content";

export const Route = createFileRoute("/legal/$page")({
  loader: ({ params }) => {
    if (!Object.hasOwn(LEGAL_PAGES, params.page)) throw notFound();
    return LEGAL_PAGES[params.page as LegalPageName];
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.title ?? "Legal"} — BeatHub` }],
  }),
  component: LegalPageView,
});

function LegalPageView() {
  const { title, sections } = Route.useLoaderData();
  const { page } = Route.useParams();
  return (
    <div className="min-h-screen">
      <SiteNav />
      <main className="mx-auto max-w-2xl px-5 py-12 sm:py-16">
        <h1 className="font-display text-4xl font-bold">{title}</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {LEGAL_REVIEWED
            ? `Version ${LEGAL_VERSION}`
            : `Draft ${LEGAL_VERSION.replace(/-draft$/, "")}. A lawyer still has to check this text.`}
        </p>
        {page === "copyright" && (
          <Link
            to="/legal/takedown"
            className="mt-6 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            Open the takedown form
          </Link>
        )}
        {sections.map(({ heading, blocks }, index) => (
          <section key={heading ?? index} className="mt-8">
            {heading && (
              <h2 className="font-display text-xl font-semibold">{heading}</h2>
            )}
            {blocks.map(({ text, list }, at) =>
              list ? (
                <ul
                  key={at}
                  className="mt-3 list-disc space-y-2 pl-5 text-muted-foreground"
                >
                  {list.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p key={at} className="mt-3 text-muted-foreground">
                  {text}
                </p>
              ),
            )}
          </section>
        ))}
      </main>
      <SiteFooter />
    </div>
  );
}
