import {
  cleanCode,
  entryMessage,
  entryReducer,
  EntryState,
  initialEntryState,
  isCompleteCode,
  isValidEmail,
  normalizeEmail,
  RESEND_SECONDS,
  resendSecondsLeft,
} from "@/src/auth/entryMachine";
import type { ErrorCode } from "@/src/contracts/m1";

const run = (events: Parameters<typeof entryReducer>[1][], from: EntryState = initialEntryState) =>
  events.reduce(entryReducer, from);

describe("entry state machine", () => {
  test("email -> sending -> code, with the resend interval starting at the send", () => {
    let state = run([{ type: "email_changed", email: "a@b.co" }, { type: "send_started" }]);
    expect(state).toMatchObject({ step: "email", busy: "sending", error: null });
    state = run([{ type: "send_succeeded", now: 1_000 }], state);
    expect(state).toMatchObject({ step: "code", busy: "idle", email: "a@b.co", resendAt: 1_000 + RESEND_SECONDS * 1000 });
  });

  test("a failed send keeps the step and the address, and the next attempt clears the error", () => {
    let state = run([{ type: "email_changed", email: "a@b.co" }, { type: "send_started" }, { type: "send_failed", code: "not_invited" }]);
    expect(state).toMatchObject({ step: "email", busy: "idle", error: "not_invited", email: "a@b.co" });
    state = run([{ type: "send_started" }], state);
    expect(state.error).toBeNull();
  });

  test("verify errors stay on the code step; editing is not required to retry", () => {
    const onCode = run([{ type: "email_changed", email: "a@b.co" }, { type: "send_succeeded", now: 0 }]);
    const failed = run([{ type: "verify_started" }, { type: "verify_failed", code: "code_expired" }], onCode);
    expect(failed).toMatchObject({ step: "code", busy: "idle", error: "code_expired" });
    expect(run([{ type: "verify_started" }], failed)).toMatchObject({ busy: "verifying", error: null });
  });

  test("Use another email returns to a blank first step", () => {
    const onCode = run([{ type: "email_changed", email: "a@b.co" }, { type: "send_succeeded", now: 5 }]);
    expect(run([{ type: "use_another_email" }], onCode)).toEqual(initialEntryState);
  });

  test("a resend restarts the 60 second interval and stays on the code step", () => {
    const first = run([{ type: "email_changed", email: "a@b.co" }, { type: "send_succeeded", now: 0 }]);
    const again = run([{ type: "send_started" }, { type: "send_succeeded", now: 70_000 }], first);
    expect(again.step).toBe("code");
    expect(again.resendAt).toBe(130_000);
  });

  test("resend countdown rounds up and never goes below zero", () => {
    const state = { resendAt: 60_000 };
    expect(resendSecondsLeft(state, 0)).toBe(60);
    expect(resendSecondsLeft(state, 59_001)).toBe(1);
    expect(resendSecondsLeft(state, 60_000)).toBe(0);
    expect(resendSecondsLeft(state, 90_000)).toBe(0);
    expect(resendSecondsLeft({ resendAt: null }, 0)).toBe(0);
  });

  test("email and code input rules", () => {
    expect(normalizeEmail("  Paper_Kick@Example.COM ")).toBe("paper_kick@example.com");
    expect(isValidEmail("paper_kick@example.com")).toBe(true);
    expect(isValidEmail("nope")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
    expect(cleanCode("12 34-56 78")).toBe("123456");
    expect(isCompleteCode("12345")).toBe(false);
    expect(isCompleteCode("123456")).toBe(true);
  });
});

describe("error mapping to one short line", () => {
  const cases: [ErrorCode | "invalid_email" | "invalid_code", string, "retry" | "back" | null][] = [
    ["not_invited", "This email isn't invited yet.", null],
    ["revoked", "Access for this email was removed.", null],
    ["code_expired", "That code expired or was already used.", null],
    ["network", "Can't reach BeatHUB.", "retry"],
    ["forbidden", "This session can't be used.", "back"],
    ["invalid_email", "Enter a valid email.", null],
    ["invalid_code", "Enter the 6 digit code.", null],
  ];
  test.each(cases)("%s", (code, line, action) => {
    expect(entryMessage(code)).toEqual({ line, action });
  });

  test("every line is one short sentence", () => {
    for (const [code] of cases) {
      const { line } = entryMessage(code);
      expect(line.length).toBeLessThanOrEqual(45);
      expect(line.split(/[.!?]\s/).length).toBe(1);
    }
  });
});
