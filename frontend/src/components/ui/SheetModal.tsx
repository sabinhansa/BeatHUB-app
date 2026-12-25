import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal, ModalProps, Platform } from "react-native";

/** iOS reports the dismissal within a frame or two. This only covers a report that never comes. */
const DISMISS_FALLBACK_MS = 700;

export interface SheetModalProps extends Omit<ModalProps, "visible" | "transparent" | "animationType" | "onDismiss"> {
  open: boolean;
  /**
   * Runs once the system has removed the window. On iOS that is later than closing it: anything
   * presented before then, such as the photo library, is attached to the closing window and vanishes
   * with it, without an error.
   */
  onGone?: () => void;
}

/** The native window under a bottom sheet. The sheet animates itself, so the window never does. */
export function SheetModal({ open, onGone, children, ...props }: SheetModalProps) {
  const [present, setPresent] = useState(open);
  const standing = useRef(open);
  if (open) standing.current = true;
  const latest = useRef({ open, onGone });
  latest.current = { open, onGone };

  const gone = useCallback(() => {
    // Reported already, or reopened meanwhile.
    if (!standing.current || latest.current.open) return;
    standing.current = false;
    setPresent(false);
    latest.current.onGone?.();
  }, []);

  useEffect(() => {
    if (open) {
      setPresent(true);
      return;
    }
    if (Platform.OS !== "ios") {
      gone();
      return;
    }
    const fallback = setTimeout(gone, DISMISS_FALLBACK_MS);
    return () => clearTimeout(fallback);
  }, [open, gone]);

  if (!open && !present) return null;
  return (
    <Modal transparent animationType="none" statusBarTranslucent navigationBarTranslucent {...props} visible={open} onDismiss={gone}>
      {children}
    </Modal>
  );
}
