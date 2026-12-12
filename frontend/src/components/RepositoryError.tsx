import React from "react";

import { ErrorState } from "@/src/components/ui/StateView";

/** Whole-screen error for a failed local repository load, with a retry. */
export function RepositoryError({ message, onRetry }: { message: string; onRetry: () => Promise<void> }) {
  return (
    <ErrorState
      title="Local data hit a snag"
      message={message}
      action={{ label: "Try again", icon: "refresh", onPress: () => void onRetry(), testID: "repository-retry" }}
      testID="repository-error"
    />
  );
}
