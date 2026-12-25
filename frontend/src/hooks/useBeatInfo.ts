import { useCallback, useEffect, useRef, useState } from "react";

import { postDuration } from "@/src/feed/postMedia";
import type { Beat as SandboxBeat } from "@/src/contracts/m1";
import { toRepoError } from "@/src/repositories/sandboxRepository";
import { useData } from "@/src/store/DataContext";

/** What Beat detail, Record and Demo detail need to show about a beat, whichever adapter served it. */
export interface BeatInfo {
  id: string;
  title: string;
  creator: string;
  /** Handle without the leading @. */
  handle: string;
  /** The creator's profile id, for their public profile. */
  creatorId?: string;
  /** The creator's uploaded photo. Fixtures have none. */
  photo?: string | null;
  /** One line: BPM, key, genre. */
  meta: string;
  /** Duration in seconds of the preview, used by the simulated players. */
  durationSec: number;
  /** Only feed beats can go in Saved; prototype catalogue beats cannot. */
  saveable: boolean;
  /** The sandbox post behind this beat, when it came from the feed: its media, caption and product. */
  post?: SandboxBeat;
}

export type BeatLoad =
  | { status: "loading" }
  | { status: "ready"; beat: BeatInfo }
  | { status: "missing" }
  | { status: "error" };

const bare = (handle: string) => handle.replace(/^@/, "");
const join = (parts: (string | number | null | undefined)[]) => parts.filter((part) => part !== null && part !== undefined && part !== "").join(" · ");

/**
 * Resolves a beat by id through `DataContext`: the sandbox feed posts first (a demo id resolves to
 * its source beat), then the prototype catalogue that older demos and producer beats still use.
 * A network failure is `error` (retryable); an unknown id is `missing`.
 */
export function useBeatInfo(id: string | null): { load: BeatLoad; retry: () => void } {
  const { ready, getPost, getBeat, sandboxAuth } = useData();
  const live = sandboxAuth !== null;
  // The lookups change identity whenever any data changes; read them through a ref so only the id,
  // readiness and Try again restart the load (no flicker back to the spinner).
  const lookups = useRef({ getPost, getBeat });
  lookups.current = { getPost, getBeat };
  const [load, setLoad] = useState<BeatLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  useEffect(() => {
    if (!ready) return;
    if (id === null) return setLoad({ status: "missing" });
    let alive = true;
    setLoad({ status: "loading" });
    const legacy = () => {
      const beat = lookups.current.getBeat(id);
      return beat
        ? ({
            status: "ready",
            beat: { id: beat.id, title: beat.title, creator: beat.producerName, handle: bare(beat.producerHandle), creatorId: beat.producerId, meta: join([`${beat.bpm} BPM`, beat.key, beat.genre]), durationSec: beat.previewDuration, saveable: false },
          } as const)
        : ({ status: "missing" } as const);
    };
    (async () => {
      try {
        let post = await lookups.current.getPost(id);
        if (post.kind === "demo" && post.beatId) post = await lookups.current.getPost(post.beatId);
        if (post.kind !== "beat") return legacy();
        return {
          status: "ready",
          beat: { id: post.id, title: post.title, creator: post.author.displayName, handle: bare(post.author.handle), creatorId: post.author.id, photo: live ? post.author.avatar?.url : null, meta: join([`${post.bpm} BPM`, post.musicalKey, post.genre]), durationSec: postDuration(post), saveable: true, post },
        } as const;
      } catch (cause) {
        return toRepoError(cause).code === "network" ? ({ status: "error" } as const) : legacy();
      }
    })().then((next) => { if (alive) setLoad(next); });
    return () => { alive = false; };
  }, [attempt, id, live, ready]);

  return { load, retry };
}
