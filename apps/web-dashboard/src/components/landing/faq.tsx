import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Icon } from "./icons";
import { ease, exit, time } from "./motion";

const ITEMS = [
  {
    q: "Can I download it today?",
    a: "Not yet. We are inviting people from the list in small waves. Join it and we will email you when your invite is ready.",
  },
  {
    q: "Can I buy a beat today?",
    a: "Not yet. The Shop and checkout are built and still being tested, so no real money moves. Everyone on the list will hear when sales open.",
  },
  {
    q: "Do I have to pick artist or producer?",
    a: "No. Everyone gets the same profile and can post, sell and buy. The two lists only ask different questions, so we can invite a good mix.",
  },
  {
    q: "What can I sell?",
    a: "Beats, loops, drum kits, sample packs, MIDI kits, presets and acapellas. You can also sell your time: a mix, a master, a custom beat or a guest verse.",
  },
  {
    q: "What does it cost?",
    a: "Joining is free. BeatHUB will keep a share of each sale. We will publish the exact number before the Shop opens.",
  },
  {
    q: "Who owns what I record?",
    a: "You own your recording. The producer owns the beat. The license you buy says how you can release the two together.",
  },
] as const;

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="l-faq-list">
      {ITEMS.map((item, i) => {
        const on = open === i;
        return (
          <div key={item.q} data-on={on}>
            <h3>
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`faq-${i}`}
                onClick={() => setOpen(on ? null : i)}
              >
                {item.q}
                <Icon name="plus" />
              </button>
            </h3>
            <div id={`faq-${i}`}>
              <AnimatePresence initial={false}>
                {on && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{
                      height: "auto",
                      opacity: 1,
                      transition: { duration: time.base, ease: ease.enter },
                    }}
                    exit={{
                      height: 0,
                      opacity: 0,
                      transition: {
                        duration: exit(time.base),
                        ease: ease.exit,
                      },
                    }}
                  >
                    <p>{item.a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        );
      })}
    </div>
  );
}
