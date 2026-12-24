import { createFileRoute, Link } from "@tanstack/react-router";
import { MotionConfig } from "motion/react";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { Faq } from "@/components/landing/faq";
import { FeedPhone } from "@/components/landing/feed-phone";
import { Licenses } from "@/components/landing/licenses";
import { OfferChat } from "@/components/landing/offer-chat";
import { OnePost } from "@/components/landing/one-post";
import { RecordTake } from "@/components/landing/record-take";
import landingCss from "@/components/landing/landing.css?url";

const TITLE = "BeatHUB: find a beat and make it yours";
const DESCRIPTION =
  "Swipe through beats and demos, record your idea over the one that hits, and buy the license from the same post. Join the first wave.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "theme-color", content: "#00B4F0" },
    ],
    links: [{ rel: "stylesheet", href: landingCss }],
  }),
  component: Landing,
});

function JoinButtons() {
  return (
    <div className="l-pair">
      <Link to="/artists" className="l-btn l-btn-ink l-btn-lg">
        Join as an artist
      </Link>
      <Link to="/producers" className="l-btn l-btn-white l-btn-lg">
        Join as a producer
      </Link>
    </div>
  );
}

function Landing() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="l-page">
        <SiteNav tone="cyan" />
        <main>
          <section className="l-hero">
            <div className="l-iris" aria-hidden="true" />
            <div className="l-wrap l-hero-grid">
              <div className="l-hero-copy">
                <h1>Find a beat and make it yours.</h1>
                <p>
                  BeatHUB is a feed of beats and demos. Swipe until one hits,
                  record your idea over it, then buy the license from the same
                  post.
                </p>
                <JoinButtons />
                <p className="l-wave-size">
                  The first wave is 50 artists and 25 producers. Get your name
                  in now.
                </p>
              </div>
              <FeedPhone />
            </div>
          </section>

          <section id="record" className="l-section l-section-record">
            <div className="l-wrap">
              <h2>Sing on it before you buy it.</h2>
              <p className="l-lead">
                Every beat in the feed has a record button. Try it on this one.
              </p>
            </div>
            <RecordTake />
          </section>

          <section id="license" className="l-section l-section-ice">
            <div className="l-wrap l-license">
              <div>
                <h2>The price is on the post.</h2>
                <p className="l-lead">
                  Producers set their own licenses. You see what each one costs
                  and what it lets you do before you pay, with no message asking
                  for a price list.
                </p>
                <p className="l-note">
                  Sample prices from the demo. Nothing on this page charges you.
                </p>
              </div>
              <Licenses />
            </div>
          </section>

          <section id="sell" className="l-section l-section-ocean">
            <div className="l-wrap l-sell">
              <div>
                <h2>Post it once. It’s already for sale.</h2>
                <p className="l-lead">
                  Attach a beat, a kit or a service to a post, and it shows up
                  in the Shop and on your profile too.
                </p>
                <blockquote>
                  “Creators should get paid right where they post.”
                </blockquote>
              </div>
              <OnePost />
            </div>
          </section>

          <section className="l-section">
            <div className="l-wrap l-deal">
              <OfferChat />
              <div>
                <h2>Settle the price in the chat.</h2>
                <p className="l-lead">
                  Ask for a better deal, order a custom beat or book a mix. When
                  you both agree, the offer goes into the cart at that price.
                </p>
              </div>
            </div>
          </section>

          <section id="questions" className="l-section l-section-slate">
            <div className="l-wrap l-faq">
              <h2>Before you join</h2>
              <Faq />
            </div>
          </section>

          <section className="l-close">
            <img src="/mark.svg" alt="" width="500" height="500" />
            <div className="l-wrap">
              <h2>Your next beat is one swipe away.</h2>
              <JoinButtons />
            </div>
          </section>
        </main>
        <SiteFooter />
      </div>
    </MotionConfig>
  );
}
