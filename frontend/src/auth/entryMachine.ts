// Sign-in entry state machine (issue 42). Pure, so the whole flow is unit tested without rendering.
// Steps: email -> code -> (profile) -> done. Errors keep the step they happened on.

import type { ErrorCode } from "@/src/contracts/m1";

/** The 60 second resend interval the sandbox Auth configuration enforces (docs/sandbox-identity.md). */
export const RESEND_SECONDS = 60;
export const CODE_LENGTH = 6;

export type EntryStep = "email" | "code";
export type EntryBusy = "idle" | "sending" | "verifying" | "apple";

export interface EntryState {
  step: EntryStep;
  email: string;
  busy: EntryBusy;
  /** The last failure, shown as one short line. Cleared by the next attempt or edit. */
  error: ErrorCode | "invalid_email" | "invalid_code" | null;
  /** Epoch ms when Resend unlocks, or null before the first code was sent. */
  resendAt: number | null;
}

export type EntryEvent =
  | { type: "email_changed"; email: string }
  | { type: "send_started" }
  | { type: "send_succeeded"; now: number }
  | { type: "send_failed"; code: ErrorCode }
  | { type: "apple_started" }
  /** The person closed the Apple sheet. Not an error. */
  | { type: "apple_cancelled" }
  | { type: "verify_started" }
  | { type: "verify_failed"; code: ErrorCode }
  /** Verify succeeded. The session decides where to go next, so the machine only goes idle. */
  | { type: "verify_succeeded" }
  | { type: "invalid_input"; error: "invalid_email" | "invalid_code" }
  | { type: "use_another_email" }
  | { type: "reset" };

export const initialEntryState: EntryState = { step: "email", email: "", busy: "idle", error: null, resendAt: null };

export function entryReducer(state: EntryState, event: EntryEvent): EntryState {
  switch (event.type) {
    case "email_changed":
      return { ...state, email: event.email, error: null };
    case "send_started":
      return { ...state, busy: "sending", error: null };
    case "send_succeeded":
      return { ...state, step: "code", busy: "idle", error: null, resendAt: event.now + RESEND_SECONDS * 1000 };
    case "send_failed":
      return { ...state, busy: "idle", error: event.code };
    case "apple_started":
      return { ...state, busy: "apple", error: null };
    case "apple_cancelled":
      return { ...state, busy: "idle", error: null };
    case "verify_started":
      return { ...state, busy: "verifying", error: null };
    case "verify_failed":
      return { ...state, busy: "idle", error: event.code };
    case "verify_succeeded":
      return { ...state, busy: "idle", error: null };
    case "invalid_input":
      return { ...state, busy: "idle", error: event.error };
    case "use_another_email":
      return { ...initialEntryState };
    case "reset":
      return { ...initialEntryState };
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  return EMAIL.test(normalizeEmail(raw));
}

/** Keeps only digits, capped at six. */
export function cleanCode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

export function isCompleteCode(code: string): boolean {
  return code.length === CODE_LENGTH;
}

/** Whole seconds until Resend unlocks (0 when it is ready). */
export function resendSecondsLeft(state: Pick<EntryState, "resendAt">, now: number): number {
  if (state.resendAt === null) return 0;
  return Math.max(0, Math.ceil((state.resendAt - now) / 1000));
}

/** The action under an error line. `retry` repeats the failed request, `back` returns to the first screen. */
export type ErrorAction = "retry" | "back" | null;

export interface EntryMessage {
  /** One short plain line. No sentence the owner has to read twice. */
  line: string;
  action: ErrorAction;
}

/** Maps every error the entry flow can show onto one line and at most one action. */
export function entryMessage(error: NonNullable<EntryState["error"]>): EntryMessage {
  switch (error) {
    case "not_invited": return { line: "This email isn't invited yet.", action: null };
    case "revoked": return { line: "Access for this email was removed.", action: null };
    case "code_expired": return { line: "That code expired or was already used.", action: null };
    case "network": return { line: "Can't reach BeatHUB.", action: "retry" };
    case "rate_limited": return { line: "Too many tries. Wait a minute, then try again.", action: null };
    case "wrong_account": return { line: "That's a different Apple account.", action: null };
    case "forbidden": return { line: "This session can't be used.", action: "back" };
    case "not_found": return { line: "Something went wrong.", action: "retry" };
    case "invalid_email": return { line: "Enter a valid email.", action: null };
    case "invalid_code": return { line: "Enter the 6 digit code.", action: null };
  }
}

/** Short line for a session that failed on cold start or was ended by the server. */
export function restoreMessage(code: ErrorCode): EntryMessage {
  return entryMessage(code);
}
