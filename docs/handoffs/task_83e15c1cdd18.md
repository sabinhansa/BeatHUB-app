# Handoff task_83e15c1cdd18: denial survives a rejected OTP (issue 42)

Resumed from `e390076` on `sabinhansa/control-42-frontend-entry-5c458a4dbd8e`.

## Change
- `frontend/src/repositories/liveSandboxRepository.ts`: `verifyCode` no longer clears the stored denial or the pending cleanup when verification starts. They clear only after the Auth client returns no error (a new session). A rejected or thrown OTP leaves the original session denied; the next restore or read retries local removal without a new access check. Transition serialization and the generation fence are unchanged.
- `frontend/__tests__/live-denial-retirement.test.ts`: new regression (revoked verdict, logout and storage removal fail, server verdict then allows the account, OTP rejected with `otp_expired` and thrown). It checks that the old session stays, `getSession` and reads stay retryable denials, and access checks stay at 1. After removal succeeds, a cold restore is signed out and a later OTP signs in.

## Validation
- `corepack yarn run verify` (pinned toolchain, Node 22.23.5): passed, 32 suites passed and 2 skipped, 393 tests passed and 12 skipped.
- `corepack yarn expo export --platform android`: exported, exit 0.

## Carried forward / still open
- Earlier playground and emulator evidence is carried forward unchanged (docs/evidence/issue-42/).
- Still open: physical-device check, audible playback, simultaneous two-device sessions, live-stack network and forbidden states, screen-reader pass.

## Workers
None active.
