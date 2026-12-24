// Safety slice of DataContext: reports, blocks, decisions and rights declarations. A block shows at
// once and is undone if the server refuses it. Fixtures keep reports and blocks in memory.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { BlockedPerson, MyDecisions, ReportReason, ReportTarget, RightsDeclaration } from "@/src/contracts/safety";
import { type SandboxModeration, toRepoError } from "@/src/repositories/sandboxRepository";

export interface LiveSafetySession {
  moderation: SandboxModeration;
  /** The signed-in profile, or null while there is none. */
  profileId: string | null;
  run: <Value>(task: () => Promise<Value>) => Promise<Value>;
}

/** What only a server can answer. Null on fixtures. */
export interface SafetyRecords {
  listDecisions: () => Promise<MyDecisions>;
  appeal: (decisionId: string, message: string) => Promise<void>;
  /** Everything stored about the viewer, as JSON text. */
  exportData: () => Promise<string>;
}

export interface SafetyState {
  /** Rejects when the server did not take the report. */
  reportContent: (target: ReportTarget, reason: ReportReason) => Promise<void>;
  isReported: (id: string) => boolean;
  /** People the viewer blocked. Their posts and comments are hidden everywhere. */
  blockedPeople: readonly BlockedPerson[];
  isBlocked: (profileId: string) => boolean;
  /** Rejects when it could not be stored; the change is undone first. */
  setBlocked: (person: BlockedPerson, blocked: boolean) => Promise<void>;
  /** Reads the list of blocked people again. */
  refreshBlocked: () => Promise<void>;
  /** Stores what the seller stated about the rights to a listing. Does nothing on fixtures. */
  declareListingRights: (id: string, declaration: RightsDeclaration) => Promise<void>;
  safetyRecords: SafetyRecords | null;
}

export function useSafetyState(userId: string | undefined, live: LiveSafetySession | null, onGone: (target: ReportTarget) => void): SafetyState {
  const [reported, setReported] = useState<ReadonlySet<string>>(() => new Set());
  const [blockedPeople, setBlockedPeople] = useState<readonly BlockedPerson[]>([]);
  /** Bumped per account and per tap, so a slow list never overwrites something newer. */
  const version = useRef(0);

  const refreshBlocked = useCallback(async () => {
    if (!live?.profileId) return;
    const mine = ++version.current;
    const people = await live.run(live.moderation.listBlocked);
    if (mine === version.current) setBlockedPeople(people);
  }, [live]);

  const owner = live ? live.profileId : userId;
  useEffect(() => {
    version.current += 1;
    setReported(new Set());
    setBlockedPeople([]);
    // The server leaves blocked people out by itself; the list is only needed for the buttons.
    refreshBlocked().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new session, not a new render, resets safety
  }, [owner, live?.moderation]);

  const reportContent = useCallback(async (target: ReportTarget, reason: ReportReason) => {
    try {
      // `run` rejects when the session ended meanwhile, so a report never marks another account's view.
      if (live) await live.run(() => live.moderation.report(target, reason));
    } catch (cause) {
      if (toRepoError(cause).code === "not_found") onGone(target);
      throw cause;
    }
    setReported((current) => new Set(current).add(target.id));
  }, [live, onGone]);

  const setBlocked = useCallback(async (person: BlockedPerson, blocked: boolean) => {
    const put = (people: readonly BlockedPerson[], on: boolean) => {
      const others = people.filter(({ id }) => id !== person.id);
      return on ? [...others, person] : others;
    };
    const mine = ++version.current;
    setBlockedPeople((people) => put(people, blocked));
    if (!live) return;
    try {
      await live.run(() => live.moderation.setBlock(person.id, blocked));
    } catch (cause) {
      if (mine === version.current) setBlockedPeople((people) => put(people, !blocked));
      throw cause;
    }
  }, [live]);

  const declareListingRights = useCallback(async (id: string, declaration: RightsDeclaration) => {
    if (live) await live.run(() => live.moderation.declareListingRights(id, declaration));
  }, [live]);

  const safetyRecords = useMemo<SafetyRecords | null>(() => live && {
    listDecisions: () => live.run(live.moderation.listDecisions),
    appeal: (decisionId, message) => live.run(() => live.moderation.appeal(decisionId, message)),
    exportData: () => live.run(live.moderation.exportData),
  }, [live]);

  const isReported = useCallback((id: string) => reported.has(id), [reported]);
  const isBlocked = useCallback((id: string) => blockedPeople.some((person) => person.id === id), [blockedPeople]);

  return useMemo(
    () => ({ reportContent, isReported, blockedPeople, isBlocked, setBlocked, refreshBlocked, declareListingRights, safetyRecords }),
    [blockedPeople, declareListingRights, isBlocked, isReported, refreshBlocked, reportContent, safetyRecords, setBlocked],
  );
}
