import { useRef, useState } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useReducedMotion,
} from "motion/react";
import { TIERS } from "./content";
import { CoverArt } from "./cover";
import { Icon, IconSwap } from "./icons";
import { ease, exit, throwTo, time } from "./motion";

const dollars = (n: number) => `$${n.toFixed(2)}`;

export function Licenses() {
  const reduce = useReducedMotion();
  const cover = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const bag = useRef<HTMLSpanElement>(null);
  const [picked, setPicked] = useState("premium");
  const [inCart, setInCart] = useState<string | null>(null);
  const tier = TIERS.find((t) => t.id === picked)!;
  const added = inCart === picked;

  function add() {
    if (added) return setInCart(null);
    const land = () => {
      setInCart(picked);
      if (bag.current && !reduce)
        animate(
          bag.current,
          { scale: [1, 1.12, 1] },
          { duration: 0.36, ease: ease.enter },
        );
    };
    if (reduce || !cover.current || !button.current || !bag.current)
      return land();
    throwTo(cover.current, button.current, bag.current, land);
  }

  return (
    <div className="l-sheet">
      <div className="l-sheet-head">
        <span className="l-thumb" ref={cover}>
          <CoverArt kind="rain" />
        </span>
        <p>
          <b>George</b>
          Kaiyo, 140 BPM
        </p>
        <span className="l-bag" ref={bag}>
          <Icon name="bag" />
          <AnimatePresence>
            {inCart && (
              <motion.i
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.5, opacity: 0 }}
                transition={{ duration: time.fast, ease: ease.enter }}
              >
                1
              </motion.i>
            )}
          </AnimatePresence>
          <span className="sr-only">
            {inCart ? "1 item in the cart" : "The cart is empty"}
          </span>
        </span>
      </div>

      <fieldset>
        <legend>Choose a license</legend>
        {TIERS.map((t) => {
          const on = t.id === picked;
          return (
            <label key={t.id} className="l-tier" data-on={on}>
              {on && (
                <motion.span
                  layoutId="tier"
                  className="l-tier-on"
                  transition={{ duration: time.base, ease: ease.move }}
                />
              )}
              <input
                type="radio"
                name="tier"
                value={t.id}
                checked={on}
                onChange={() => setPicked(t.id)}
              />
              <span className="l-tier-name">
                <b>{t.name}</b>
                {t.files}
              </span>
              <span className="l-num">{dollars(t.price)}</span>
              <AnimatePresence initial={false}>
                {on && (
                  <motion.span
                    className="l-terms"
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
                    {t.terms.map((term, i) => (
                      <motion.span
                        key={term.text}
                        data-off={!term.included}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: time.base,
                          ease: ease.enter,
                          delay: i * time.row,
                        }}
                      >
                        <Icon name={term.included ? "check" : "dash"} />
                        {term.text}
                      </motion.span>
                    ))}
                  </motion.span>
                )}
              </AnimatePresence>
            </label>
          );
        })}
      </fieldset>

      <div className="l-sheet-foot">
        <p>
          Total
          <span className="l-roll l-num">
            <AnimatePresence initial={false}>
              <motion.b
                key={tier.price}
                initial={{ y: "100%", opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: "-100%", opacity: 0 }}
                transition={{ duration: time.base, ease: ease.move }}
              >
                {dollars(tier.price)}
              </motion.b>
            </AnimatePresence>
          </span>
        </p>
        <button
          ref={button}
          type="button"
          className="l-btn l-btn-cyan"
          onClick={add}
        >
          <IconSwap on={added} from="bag" to="check" />
          {added ? "In the cart" : "Add to cart"}
        </button>
      </div>
    </div>
  );
}
