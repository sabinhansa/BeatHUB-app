import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CoverArt } from "./cover";
import { Icon } from "./icons";
import { ease, exit, time } from "./motion";

type Answer = "open" | "accepted" | "declined";

const swap = {
  initial: { opacity: 0, scale: 0.95 },
  animate: { opacity: 1, scale: 1 },
  exit: {
    opacity: 0,
    scale: 0.95,
    transition: { duration: exit(time.fast), ease: ease.exit },
  },
  transition: { duration: time.fast, ease: ease.enter },
};

export function OfferChat() {
  const [answer, setAnswer] = useState<Answer>("open");
  return (
    <div
      className="l-chat"
      role="group"
      aria-label="Sample chat about an offer"
    >
      <p className="l-who">
        <i>E</i>Eli Marlowe
      </p>
      <p className="l-bubble l-mine">
        Could you do $750? I want to build the whole EP around it.
      </p>
      <p className="l-bubble">Meet me at $900 and nobody else gets it.</p>
      <div className="l-offer">
        <span className="l-thumb">
          <CoverArt kind="dots" />
        </span>
        <p>
          <b>Last Train Out</b>
          Exclusive rights
        </p>
        <span className="l-num">$900</span>
        <div className="l-offer-act">
          <AnimatePresence initial={false} mode="popLayout">
            {answer === "open" ? (
              <motion.div key="open" className="l-pair" {...swap}>
                <button
                  type="button"
                  className="l-btn l-btn-cyan"
                  onClick={() => setAnswer("accepted")}
                >
                  Accept
                </button>
                <button
                  type="button"
                  className="l-btn l-btn-raised"
                  onClick={() => setAnswer("declined")}
                >
                  Decline
                </button>
              </motion.div>
            ) : (
              <motion.div key={answer} className="l-answer" {...swap}>
                {answer === "accepted" && (
                  <motion.i
                    initial={{ scale: 0.6 }}
                    animate={{ scale: [0.6, 1.12, 1] }}
                    transition={{ duration: 0.36, ease: ease.enter }}
                  >
                    <Icon name="check" />
                  </motion.i>
                )}
                <span role="status">
                  {answer === "accepted" ? "In your cart at $900" : "Declined"}
                </span>
                <button type="button" onClick={() => setAnswer("open")}>
                  Undo
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <div className="l-reply">
        <AnimatePresence initial={false}>
          {answer === "accepted" && (
            <motion.p
              className="l-bubble l-mine"
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{
                opacity: 0,
                scale: 0.95,
                transition: { duration: exit(time.base), ease: ease.exit },
              }}
              transition={{ duration: time.base, ease: ease.enter, delay: 0.3 }}
            >
              Done. Sending you the first demo tonight.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
