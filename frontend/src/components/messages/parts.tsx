// Small shared pieces for Messages (lane M): routes, avatar, search field and time labels.
import { Ionicons } from "@expo/vector-icons";
import type { Href } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { initialsOf } from "@/src/data/messageFixtures";
import { color, layout, radius, spacing, textStyles, weight } from "@/src/theme";
import type { ChatProfile } from "@/src/types/messages";

// Routes ---------------------------------------------------------------------------------------

export const MESSAGES_HOME = "/artist/messages" as Href;
export const threadRoute = (threadId: string) => ({ pathname: "/artist/messages/[threadId]", params: { threadId } }) as unknown as Href;
/** Opens (or starts) the 1:1 thread with a profile. Public profiles push this from their Message button. */
export const messageWithRoute = (profileId: string) => ({ pathname: "/artist/messages/with/[profileId]", params: { profileId } }) as unknown as Href;
export type ShareKind = "beat" | "listing" | "demo" | "service";
/**
 * People picker that sends a shared item as a card: `/artist/messages/share?kind=listing&id=...`.
 * `kind=service` (with `pkg`) skips the picker and sends a service request straight to the provider.
 */
export const shareInChatRoute = (kind: ShareKind, id: string, pkg?: string) =>
  ({ pathname: "/artist/messages/share", params: pkg ? { kind, id, pkg } : { kind, id } }) as unknown as Href;

// Avatar ---------------------------------------------------------------------------------------

export function Avatar({ profile, size = 48 }: { profile: Pick<ChatProfile, "name" | "color">; size?: number }) {
  return (
    <View
      style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: profile.color }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={[styles.initials, size < 40 && styles.initialsSm]} maxFontSizeMultiplier={1.2}>{initialsOf(profile.name)}</Text>
    </View>
  );
}

// Search ---------------------------------------------------------------------------------------

export function SearchField({ value, onChange, placeholder, label, testID, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; testID?: string; autoFocus?: boolean }) {
  return (
    <View style={styles.search}>
      <Ionicons name="search" size={18} color={color.outline} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.outline}
        style={styles.input}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        autoFocus={autoFocus}
        accessibilityLabel={label}
        testID={testID}
      />
      {value ? (
        <Pressable onPress={() => onChange("")} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={12}>
          <Ionicons name="close-circle" size={18} color={color.outline} />
        </Pressable>
      ) : null}
    </View>
  );
}

// Time -----------------------------------------------------------------------------------------

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b) - startOfDay(a)) / 86_400_000);

export function clockTime(iso: string): string {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h % 12 === 0 ? 12 : h % 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Inbox time: "now", "12m", "3:41 PM", "Yesterday", "Mon", "Nov 28". */
export function inboxTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const mins = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const days = daysBetween(d, now);
  if (days === 0) return clockTime(iso);
  if (days === 1) return "Yesterday";
  if (days < 7) return DAYS[d.getDay()].slice(0, 3);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** Day separator in a conversation: "Today", "Yesterday", "Monday", "Nov 28". */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const days = daysBetween(d, now);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return DAYS[d.getDay()];
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function sameDay(a: string, b: string): boolean {
  return startOfDay(new Date(a)) === startOfDay(new Date(b));
}

const styles = StyleSheet.create({
  avatar: { alignItems: "center", justifyContent: "center" },
  initials: { ...textStyles.heading, ...weight.semibold, color: color.text },
  initialsSm: { ...textStyles.meta, ...weight.semibold },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    height: layout.minTouch,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: color.panel,
  },
  input: { ...textStyles.body, flex: 1, color: color.text, paddingVertical: 0, height: "100%" },
});
