// @ts-nocheck
import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

const OG_IMAGE = "https://raw.githubusercontent.com/sabinhansa/beathub-app/main/frontend/public/og-image.png";

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en" style={{ height: "100%" }}>
      <head>
        <meta charSet="utf-8" />
        <title>BeatHUB · Find a beat and make it yours</title>
        <meta name="theme-color" content="#05080B" />
        <meta name="color-scheme" content="dark" />
        <meta
          name="description"
          content="BeatHUB is where artists find beats, record demos on them and license them from producers in minutes. Swipe the feed, tap a beat, make it yours."
        />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        {/* Link previews. Keep in step with public/index.html, which the single-page web build uses. */}
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="BeatHUB" />
        <meta property="og:title" content="BeatHUB · Find a beat and make it yours" />
        <meta property="og:description" content="Swipe beats, record a demo on the one you love and license it from the producer in minutes." />
        <meta property="og:image" content={OG_IMAGE} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content={OG_IMAGE} />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        {/*
          Disable body scrolling on web to make ScrollView components work correctly.
          If you want to enable scrolling, remove `ScrollViewStyleReset` and
          set `overflow: auto` on the body style below.
        */}
        <ScrollViewStyleReset />
        <style
          dangerouslySetInnerHTML={{
            __html: `
              body > div:first-child { position: fixed !important; top: 0; left: 0; right: 0; bottom: 0; }
              [role="tablist"] [role="tab"] * { overflow: visible !important; }
              [role="heading"], [role="heading"] * { overflow: visible !important; }
              :where(:focus-visible) { outline: 2px solid #00B4F0; outline-offset: 2px; }
            `,
          }}
        />
      </head>
      <body
        style={{
          margin: 0,
          height: "100%",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {children}
      </body>
    </html>
  );
}
