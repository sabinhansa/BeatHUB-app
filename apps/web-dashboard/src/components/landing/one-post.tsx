import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Cover } from "./content";
import { CoverArt } from "./cover";
import { Icon } from "./icons";
import { ease, exit, time } from "./motion";

const PLACES = [
  { id: "drops", label: "In Drops" },
  { id: "shop", label: "In the Shop" },
  { id: "profile", label: "On your profile" },
] as const;
type Place = (typeof PLACES)[number]["id"];

const SHOP: readonly {
  title: string;
  line: string;
  price: string;
  cover: Cover;
}[] = [
  {
    title: "Solar Flare",
    line: "Dex Kairo",
    price: "$19.99",
    cover: "dots",
  },
  {
    title: "Afterglow",
    line: "Dex Kairo",
    price: "$19.99",
    cover: "slope",
  },
  {
    title: "Last Train Out",
    line: "Eli Marlowe",
    price: "$29.99",
    cover: "dots",
  },
];

const TILES: readonly Cover[] = ["rain", "slope", "dots", "slope", "rain"];

const travel = { duration: time.page, ease: ease.move };

/** The same beat, carried from one place to the next. It never leaves the screen. */
export function OnePost() {
  const [place, setPlace] = useState<Place>("drops");
  const art = (
    <motion.span layoutId="post-art" className="l-thumb" transition={travel}>
      <CoverArt kind="disc" />
    </motion.span>
  );
  const name = (
    <motion.b layoutId="post-name" layout="position" transition={travel}>
      Contagious
    </motion.b>
  );
  const price = (
    <motion.span
      layoutId="post-price"
      layout="position"
      className="l-num l-price"
      transition={travel}
    >
      $34.99
    </motion.span>
  );

  return (
    <div className="l-place">
      <div className="l-seg" role="group" aria-label="Where the beat shows up">
        {PLACES.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={p.id === place}
            onClick={() => setPlace(p.id)}
          >
            {p.id === place && (
              <motion.span
                layoutId="place"
                className="l-seg-on"
                transition={travel}
              >
                <motion.i
                  key={p.id}
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: [1, 1.12, 1] }}
                  transition={{ duration: time.page, ease: "easeInOut" }}
                />
              </motion.span>
            )}
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      <div className="l-stage">
        <AnimatePresence initial={false}>
          <motion.div
            key={place}
            className={`l-stage-${place}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: exit(time.base) } }}
            transition={{ duration: time.base, ease: ease.enter }}
          >
            {place === "drops" && (
              <>
                {art}
                <div>
                  <p className="l-who">
                    <i>K</i>Kaiyo
                  </p>
                  <p>
                    Contagious, mastered. Thanks for all the demos on this one.
                  </p>
                  <p className="l-tag">
                    {name}
                    {price}
                  </p>
                </div>
              </>
            )}
            {place === "shop" &&
              [SHOP[0], null, SHOP[1], SHOP[2]].map((row, i) =>
                row === null ? (
                  <div key="own" className="l-row l-row-own">
                    {art}
                    <p>
                      {name}
                      Kaiyo
                    </p>
                    {price}
                  </div>
                ) : (
                  <motion.div
                    key={row.title}
                    className="l-row"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: time.base,
                      ease: ease.enter,
                      delay: i * time.row,
                    }}
                  >
                    <span className="l-thumb">
                      <CoverArt kind={row.cover} />
                    </span>
                    <p>
                      <b>{row.title}</b>
                      {row.line}
                    </p>
                    <span className="l-num l-price">{row.price}</span>
                  </motion.div>
                ),
              )}
            {place === "profile" && (
              <>
                <div className="l-tile l-tile-own">
                  {art}
                  <p className="l-tag">
                    {name}
                    {price}
                  </p>
                </div>
                {TILES.map((kind, i) => (
                  <motion.span
                    key={i}
                    className="l-tile l-thumb"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: time.base,
                      ease: ease.enter,
                      delay: (i + 1) * time.row,
                    }}
                  >
                    <CoverArt kind={kind} />
                    <Icon name="play" />
                  </motion.span>
                ))}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
