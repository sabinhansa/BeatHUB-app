// Beta Review is a tester-flagged screen kept out of everyday navigation. It is on only when
// EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW=true (put it in the untracked .env.local) and only for the
// signed-in demo user (one profile type for everyone). Read at call time so tests can flip it.
export function betaReviewEnabled(): boolean {
  return process.env.EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW === "true";
}
