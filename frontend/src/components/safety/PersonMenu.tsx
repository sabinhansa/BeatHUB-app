import React, { useRef, useState } from "react";

import { useToast } from "@/src/components/ToastProvider";
import { ReportSheet } from "@/src/components/safety/ReportSheet";
import { ModalSheet, SheetRow } from "@/src/components/ui";
import type { BlockedPerson } from "@/src/contracts/safety";
import { useData } from "@/src/store/DataContext";

interface PersonMenuProps {
  person: BlockedPerson;
  visible: boolean;
  onClose: () => void;
  onShare?: () => void;
  /** In a conversation: choose one message to report. */
  onReportMessage?: () => void;
}

/** What you can do about another person: share, report or block. */
export function PersonMenu({ person, visible, onClose, onShare, onReportMessage }: PersonMenuProps) {
  const { isBlocked, setBlocked } = useData();
  const { showToast } = useToast();
  const [reporting, setReporting] = useState(false);
  const after = useRef<(() => void) | null>(null);
  const blocked = isBlocked(person.id);

  // A second sheet, or the system share sheet, can only open once this one has gone.
  const closeThen = (run: () => void) => {
    after.current = run;
    onClose();
  };
  const toggleBlock = async () => {
    onClose();
    try {
      await setBlocked(person, !blocked);
      showToast(blocked ? `You unblocked @${person.handle}.` : `You blocked @${person.handle}.`, "success");
    } catch {
      showToast(`Couldn't ${blocked ? "unblock" : "block"} @${person.handle}. Try again.`, "error");
    }
  };

  return (
    <>
      <ModalSheet
        visible={visible}
        onRequestClose={onClose}
        onDismissed={() => {
          const run = after.current;
          after.current = null;
          run?.();
        }}
        label={`Options for ${person.displayName}`}
        testID="person-menu"
      >
        {onShare ? <SheetRow icon="share-outline" label="Share profile" onPress={() => closeThen(onShare)} testID="person-share" /> : null}
        {onReportMessage ? <SheetRow icon="chatbubble-ellipses-outline" label="Report a message" onPress={() => closeThen(onReportMessage)} testID="person-report-message" /> : null}
        <SheetRow icon="flag-outline" label={onReportMessage ? "Report this person" : "Report"} onPress={() => closeThen(() => setReporting(true))} testID="person-report" />
        <SheetRow
          icon={blocked ? "lock-open-outline" : "ban-outline"}
          label={blocked ? "Unblock" : "Block"}
          tone={blocked ? "default" : "danger"}
          accessibilityHint={blocked ? undefined : "You won't see each other's posts, comments or messages"}
          onPress={() => void toggleBlock()}
          testID="person-block"
        />
      </ModalSheet>
      <ReportSheet subject={{ type: "profile", id: person.id, person }} visible={reporting} onClose={() => setReporting(false)} />
    </>
  );
}
