import { Href, useRouter } from "expo-router";
import React from "react";

import { AppText } from "@/src/components/ui";
import type { LegalPageName } from "@/src/legal/content";
import { legalRoute } from "@/src/navigation/routes";

/** A link to a legal page, inside a line of small text. */
export function LegalLink({ page, children }: { page: LegalPageName; children: string }) {
  const router = useRouter();
  return (
    <AppText variant="meta" tone="primary" accessibilityRole="link" onPress={() => router.push(legalRoute(page) as Href)} testID={`legal-link-${page}`}>
      {children}
    </AppText>
  );
}
