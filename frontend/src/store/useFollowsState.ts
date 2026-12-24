// Follows slice of DataContext. The tap shows at once. On a live session one writer per person then
// sends the latest wanted value until the server agrees, and a failure returns to what the server
// last confirmed. Fixtures keep follows in memory.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Person } from "@/src/contracts/social";
import { SEED_FOLLOWING } from "@/src/data/feedContent";
import type { SandboxSocial } from "@/src/repositories/sandboxRepository";

export interface LiveSocialSession {
  social: SandboxSocial;
  /** The signed-in profile, or null while there is none. */
  profileId: string | null;
  /** Runs a call inside the current session: retries network errors and ends the session on a denial. */
  run: <Value>(task: () => Promise<Value>) => Promise<Value>;
}

export interface FollowsState {
  isFollowing: (id: string) => boolean;
  /** Optimistic. `onFailed` runs when the server could not store it and the change was undone. */
  setFollowing: (id: string, following: boolean, onFailed?: () => void) => void;
}

const NOBODY: ReadonlySet<string> = new Set();

export function useFollowsState(userId: string | undefined, live: LiveSocialSession | null, onPerson: (person: Person) => void): FollowsState {
  const [followed, setFollowed] = useState<ReadonlySet<string>>(NOBODY);
  const wanted = useRef(followed);
  const confirmed = useRef(followed);
  const writing = useRef(new Set<string>());
  /** Everyone tapped in this session. Their state is newer than a list that is still loading. */
  const touched = useRef(new Set<string>());
  /** Bumped per account, so a reply for the previous one is dropped. */
  const session = useRef(0);

  const publish = useCallback((next: ReadonlySet<string>) => {
    wanted.current = next;
    setFollowed(next);
  }, []);

  const owner = live ? live.profileId : userId;
  useEffect(() => {
    session.current += 1;
    const mine = session.current;
    writing.current = new Set();
    touched.current = new Set();
    // The demo user follows a few creators out of the box, so the feed's Following tab has posts.
    confirmed.current = live ? NOBODY : new Set(SEED_FOLLOWING);
    publish(confirmed.current);
    if (!live || !live.profileId) return;
    live.run(live.social.listFollowedIds).then(
      (ids) => {
        if (mine !== session.current) return;
        const listed = (state: ReadonlySet<string>) => new Set([
          ...ids.filter((id) => !touched.current.has(id)),
          ...[...touched.current].filter((id) => state.has(id)),
        ]);
        confirmed.current = listed(confirmed.current);
        publish(listed(wanted.current));
      },
      () => undefined, // Follow buttons still work; the next session start reads the list again.
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new session, not a new render, resets follows
  }, [owner, live?.social, publish]);

  const setFollowing = useCallback((id: string, on: boolean, onFailed?: () => void) => {
    if (wanted.current.has(id) === on) return;
    const put = (set: ReadonlySet<string>, value: boolean) => {
      const next = new Set(set);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    };
    touched.current.add(id);
    publish(put(wanted.current, on));
    if (!live || writing.current.has(id)) return; // the running writer re-reads the wanted value
    const mine = session.current;
    const writers = writing.current;
    writers.add(id);
    void (async () => {
      let person: Person | null = null;
      try {
        while (mine === session.current && wanted.current.has(id) !== (person?.viewer.following ?? !on)) {
          const next = wanted.current.has(id);
          person = await live.run(() => live.social.setFollowing(id, next));
          if (mine !== session.current) return;
          confirmed.current = put(confirmed.current, next);
          onPerson(person);
        }
      } catch {
        if (mine !== session.current) return;
        publish(put(wanted.current, confirmed.current.has(id)));
        onFailed?.();
      } finally {
        writers.delete(id);
      }
    })();
  }, [live, onPerson, publish]);

  const isFollowing = useCallback((id: string) => followed.has(id), [followed]);
  return useMemo(() => ({ isFollowing, setFollowing }), [isFollowing, setFollowing]);
}
