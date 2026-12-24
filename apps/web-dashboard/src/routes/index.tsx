import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Mascot, type Mood } from "@/components/landing/mascot";
import {
  checkSignup,
  sendSignup,
  type SignupProblem,
} from "@/components/landing/signup";
import landingCss from "@/components/landing/landing.css?url";

const TITLE = "BeatHUB: get in early";
const DESCRIPTION =
  "An app for swiping through beats and recording over the one that hits. Leave your details to join the demo.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    links: [{ rel: "stylesheet", href: landingCss }],
  }),
  component: Landing,
});

/** What the logo does while each field has the focus. */
const MOODS: Record<string, Mood> = {
  name: "look",
  email: "look",
  link: "nod",
};

function Landing() {
  const [mood, setMood] = useState<Mood>("idle");
  const [problem, setProblem] = useState<SignupProblem | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<{ name: string; email: string } | null>(
    null,
  );
  const page = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const thanks = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (done) thanks.current?.focus();
  }, [done]);

  function refuse(next: SignupProblem, form: HTMLFormElement) {
    setProblem(next);
    if (next.field)
      (form.elements.namedItem(next.field) as HTMLInputElement).focus();
    setMood("no");
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const read = (key: string) => String(data.get(key) ?? "").trim();
    const name = read("name");
    const email = read("email");
    const wrong = checkSignup(name, email);
    if (wrong) return refuse(wrong, form);

    setProblem(null);
    setSending(true);
    setMood("wait");
    const failed = await sendSignup(name, email, read("link"));
    setSending(false);
    if (failed) return refuse(failed, form);

    // The page turns cyan from the button that was pressed.
    const from = button.current?.getBoundingClientRect();
    if (from && page.current) {
      page.current.style.setProperty("--x", `${from.left + from.width / 2}px`);
      page.current.style.setProperty("--y", `${from.top + from.height / 2}px`);
    }
    setMood("jump");
    setDone({ name: name.split(/\s+/)[0], email });
    window.scrollTo({ top: 0 });
  }

  const field = (name: string) => ({
    name,
    id: name,
    onFocus: () => setMood(MOODS[name]),
    onBlur: () =>
      setMood((now) => (now === MOODS[name] || now === "no" ? "idle" : now)),
    onInput: () => {
      setProblem(null);
      setMood(MOODS[name]);
    },
    "aria-invalid": problem?.field === name,
    "aria-describedby": problem?.field === name ? "problem" : undefined,
  });

  return (
    <div className="l-page" data-done={!!done} ref={page}>
      <div className="l-iris" aria-hidden="true" />
      <main>
        <Mascot mood={mood} />
        {done ? (
          <div className="l-thanks">
            <h1 ref={thanks} tabIndex={-1}>
              Got it, {done.name}.
            </h1>
            <p>
              Now it’s our turn. We’ll write to <b>{done.email}</b> when we’ve
              made up our minds.
            </p>
          </div>
        ) : (
          <>
            <h1>Get into BeatHUB early</h1>
            <p>
              Swipe through beats and record over the one that hits. It’s not
              out yet, so tell us who you are and we’ll get back to you.
            </p>
            <form onSubmit={onSubmit} noValidate>
              <label htmlFor="name">Your name</label>
              <input
                {...field("name")}
                autoComplete="name"
                maxLength={80}
                required
              />
              <label htmlFor="email">Email</label>
              <input
                {...field("email")}
                type="email"
                autoComplete="email"
                maxLength={254}
                required
              />
              <label htmlFor="link">
                Something you made <span>(optional)</span>
              </label>
              <input
                {...field("link")}
                inputMode="url"
                autoCapitalize="none"
                autoComplete="off"
                placeholder="Link to a song, a beat or your profile"
                maxLength={300}
              />
              <p id="problem" role="alert">
                {problem?.text}
              </p>
              <button ref={button} type="submit" aria-disabled={sending}>
                {sending ? "Knocking…" : "Let me in"}
              </button>
            </form>
            <p className="l-small">
              A real person picks who joins the demo. We only use your details
              for that.
            </p>
          </>
        )}
      </main>
      <footer>
        <Link to="/legal/$page" params={{ page: "privacy" }}>
          Privacy
        </Link>
        <Link to="/legal/$page" params={{ page: "terms" }}>
          Terms
        </Link>
        <Link to="/legal/takedown">Report content</Link>
      </footer>
    </div>
  );
}
