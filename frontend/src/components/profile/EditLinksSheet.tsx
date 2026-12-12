import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";

import { normalizeMusicLink, PLATFORMS } from "@/src/components/profile/musicLinks";
import { AppText, Button, ModalSheet } from "@/src/components/ui";
import { duration, usePulse, useStaggeredEntrance } from "@/src/motion";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";
import type { MusicPlatform, ProfileLinks } from "@/src/types";

type Drafts = Record<MusicPlatform, string>;
type Errors = Partial<Record<MusicPlatform, string>>;

const toDrafts = (links: ProfileLinks | undefined): Drafts => ({
  spotify: links?.spotify ?? "",
  appleMusic: links?.appleMusic ?? "",
  soundcloud: links?.soundcloud ?? "",
  youtube: links?.youtube ?? "",
});

function LinkField({ index, platform, value, error, onChange, onBlur }: {
  index: number;
  platform: (typeof PLATFORMS)[number];
  value: string;
  error?: string;
  onChange: (value: string) => void;
  onBlur: () => void;
}) {
  const entrance = useStaggeredEntrance(index);
  return (
    <Animated.View style={[styles.field, entrance]}>
      <View style={[styles.inputRow, error ? styles.invalid : null]}>
        <MaterialCommunityIcons name={platform.icon} size={20} color={value ? color.text : color.outline} />
        <TextInput
          value={value}
          onChangeText={onChange}
          onBlur={onBlur}
          placeholder={platform.placeholder}
          placeholderTextColor={color.outline}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          textContentType="URL"
          returnKeyType="done"
          accessibilityLabel={`${platform.label} link`}
          accessibilityHint={error}
          style={styles.input}
          testID={`links-${platform.key}`}
        />
        {value ? (
          <Pressable
            onPress={() => onChange("")}
            accessibilityRole="button"
            accessibilityLabel={`Clear ${platform.label} link`}
            style={styles.clear}
            testID={`links-${platform.key}-clear`}
          >
            <Ionicons name="close-circle" size={18} color={color.outline} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite" testID={`links-${platform.key}-error`}>
          <Ionicons name="alert-circle-outline" size={14} color={color.error} />
          <AppText variant="meta" tone="error">{error}</AppText>
        </View>
      ) : null}
    </Animated.View>
  );
}

/**
 * Music links editor. One field per platform; paste a profile link in nearly any shape (with or
 * without https, trailing slash, share query). Each field checks itself when it loses focus and
 * again on Save; Save stores the normalised links through DataContext, pulses, then closes.
 */
export function EditLinksSheet({ visible, onClose, onSaved, onDismissed }: { visible: boolean; onClose: () => void; onSaved?: () => void; onDismissed?: () => void }) {
  const { viewerProfile, saveProfileLinks } = useData();
  const [drafts, setDrafts] = useState<Drafts>(() => toDrafts(viewerProfile.links));
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const pulse = usePulse();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible) return;
    setDrafts(toDrafts(viewerProfile.links));
    setErrors({});
    setFailed(false);
    // Reset only when the sheet opens, not while the user edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const check = (key: MusicPlatform, value: string) => {
    const result = normalizeMusicLink(key, value);
    setErrors((current) => ({ ...current, [key]: result.ok ? undefined : result.message }));
    return result;
  };

  const save = async () => {
    const links: ProfileLinks = {};
    let valid = true;
    for (const spec of PLATFORMS) {
      const result = check(spec.key, drafts[spec.key]);
      if (!result.ok) valid = false;
      else if (result.url) links[spec.key] = result.url;
    }
    if (!valid) return;
    setSaving(true);
    setFailed(false);
    try {
      await saveProfileLinks(links);
      setDrafts(toDrafts(links));
      pulse.pulse();
      timer.current = setTimeout(() => {
        onSaved?.();
        onClose();
      }, duration.pulse * 0.6);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet visible={visible} onRequestClose={onClose} onDismissed={onDismissed} label="Music links" testID="links-sheet">
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.body}>
          <View style={styles.heading}>
            <AppText variant="heading">Music links</AppText>
            <AppText variant="caption" tone="secondary">Paste the link to your page. Listeners open it in their app.</AppText>
          </View>
          {PLATFORMS.map((platform, index) => (
            <LinkField
              key={platform.key}
              index={index}
              platform={platform}
              value={drafts[platform.key]}
              error={errors[platform.key]}
              onChange={(value) => {
                setDrafts((current) => ({ ...current, [platform.key]: value }));
                if (errors[platform.key]) setErrors((current) => ({ ...current, [platform.key]: undefined }));
              }}
              onBlur={() => check(platform.key, drafts[platform.key])}
            />
          ))}
          {failed ? (
            <AppText variant="caption" tone="error" accessibilityRole="alert" testID="links-save-error">Couldn&apos;t save your links. Try again.</AppText>
          ) : null}
          <Animated.View style={pulse.style}>
            <Button label={failed ? "Try again" : "Save links"} fullWidth loading={saving} onPress={() => void save()} testID="links-save" />
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: layout.gutter, paddingTop: spacing.xs, paddingBottom: spacing.sm, gap: spacing.md },
  heading: { gap: spacing.xs },
  field: { gap: spacing.xs },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: layout.minTouch + 4,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: color.panel,
  },
  invalid: { borderWidth: layout.controlBorder, borderColor: color.error },
  input: { flex: 1, color: color.text, minHeight: layout.minTouch, ...textStyles.body },
  clear: { width: layout.minTouch, height: layout.minTouch, marginRight: -spacing.md, alignItems: "center", justifyContent: "center" },
  error: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
});
