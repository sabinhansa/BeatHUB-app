import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { handleFromInput, profileInputMessage } from "@/src/components/auth/CreateProfileScreen";
import { FormField } from "@/src/components/producer/FormField";
import { EditLinksSheet } from "@/src/components/profile/EditLinksSheet";
import { linkedPlatforms } from "@/src/components/profile/musicLinks";
import { ProfileAvatar } from "@/src/components/profile/ProfileAvatar";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, Header, ModalSheet, SheetRow, FooterBar } from "@/src/components/ui";
import { usePressScale } from "@/src/motion";
import { ROUTES } from "@/src/navigation/routes";
import { ProfileInputError } from "@/src/repositories/sandboxRepository";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing } from "@/src/theme";

const HANDLE = /^[a-z0-9_]{3,24}$/;
export const NAME_MAX = 40;
export const BIO_MAX = 160;

interface Form {
  displayName: string;
  handle: string;
  bio: string;
  avatarUri: string | null;
}

type Errors = Partial<Record<"displayName" | "handle", string>>;

function validate(form: Form): Errors {
  const errors: Errors = {};
  if (!form.displayName.trim()) errors.displayName = profileInputMessage("invalid_display_name");
  if (!HANDLE.test(form.handle)) errors.handle = profileInputMessage("invalid_handle");
  return errors;
}

/** One line in the "How profiles work" card: a glyph, a short title and the detail. */
function Caveat({ icon, title, detail, testID }: { icon: keyof typeof Ionicons.glyphMap; title: string; detail: string; testID: string }) {
  return (
    <View style={styles.caveat} accessible accessibilityLabel={`${title}. ${detail}`} testID={testID}>
      <Ionicons name={icon} size={18} color={color.primary} style={styles.caveatIcon} />
      <View style={styles.caveatText}>
        <AppText variant="bodyStrong">{title}</AppText>
        <AppText variant="caption" tone="secondary">{detail}</AppText>
      </View>
    </View>
  );
}

/** A full-width settings row with a detail line and a chevron. */
function LinkRow({ icon, title, detail, badge, onPress, testID }: { icon: keyof typeof Ionicons.glyphMap; title: string; detail: string; badge?: string; onPress: () => void; testID: string }) {
  const press = usePressScale();
  return (
    <Pressable onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel={`${title}, ${detail}${badge ? `, ${badge}` : ""}`} testID={testID}>
      <Animated.View style={[styles.row, press.style]}>
        <View style={styles.rowIcon} accessible={false}>
          <Ionicons name={icon} size={18} color={color.text} />
        </View>
        <View style={styles.rowText}>
          <View style={styles.rowTitle}>
            <AppText variant="bodyStrong">{title}</AppText>
            {badge ? (
              <View style={styles.badge} testID={`${testID}-badge`}>
                <AppText variant="count" tone="secondary">{badge}</AppText>
              </View>
            ) : null}
          </View>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{detail}</AppText>
        </View>
        <Ionicons name="chevron-forward" size={16} color={color.outline} />
      </Animated.View>
    </Pressable>
  );
}

/**
 * Profile settings: the one place to manage your profile. Change or remove the profile photo, edit
 * name, handle and bio, open the music links editor, and read how profiles work in this beta
 * (one profile type for everyone; music links are not verified yet). Save is enabled once something
 * changed; leaving with unsaved changes asks first.
 */
export function ProfileManagementScreen() {
  const router = useRouter();
  const { user } = useApp();
  const { viewerProfile, saveProfileDetails, sandboxAuth } = useData();
  const { showToast } = useToast();
  const live = sandboxAuth !== null;

  const initial = useMemo<Form>(() => ({
    displayName: viewerProfile.displayName ?? user?.name ?? "",
    handle: (viewerProfile.handle ?? user?.handle ?? "").replace(/^@/, ""),
    bio: viewerProfile.bio ?? "",
    avatarUri: viewerProfile.avatarUri ?? null,
  }), [user?.handle, user?.name, viewerProfile]);

  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [linksOpen, setLinksOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const afterPhotoSheet = useRef<(() => void) | null>(null);
  const afterDiscardSheet = useRef<(() => void) | null>(null);
  const touched = useRef(false);

  // The stored profile can arrive after the screen opens; take it until the first edit.
  useEffect(() => {
    if (!touched.current) setForm(initial);
  }, [initial]);

  const dirty = form.displayName !== initial.displayName || form.handle !== initial.handle || form.bio !== initial.bio || form.avatarUri !== initial.avatarUri;
  const links = linkedPlatforms(viewerProfile.links);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    touched.current = true;
    setForm((current) => ({ ...current, [key]: value }));
    setFailed(null);
    if (key in errors) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const leave = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistProfile));
  const back = () => (dirty && !saving ? setDiscardOpen(true) : leave());

  // Android system Back asks about unsaved changes too. Nothing is pushed over this screen, so it
  // is the top screen for as long as it is mounted.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!dirty || saving) return false;
      setDiscardOpen(true);
      return true;
    });
    return () => sub.remove();
  }, [dirty, saving]);

  const pick = async (source: "library" | "camera") => {
    setPhotoError(null);
    try {
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setPhotoError(permission.canAskAgain ? "BeatHUB needs camera access to take a photo." : "Camera access is off. Turn it on in Settings.");
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7 };
      const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.[0]?.uri) return;
      set("avatarUri", result.assets[0].uri);
    } catch {
      setPhotoError("Couldn't open your photos. Try again.");
    }
  };

  const photoAction = (run: () => void) => {
    afterPhotoSheet.current = run;
    setPhotoOpen(false);
  };

  const save = async () => {
    const clean: Form = { ...form, displayName: form.displayName.trim(), handle: form.handle.trim(), bio: form.bio.trim() };
    const found = validate(clean);
    setErrors(found);
    if (found.displayName || found.handle) return;
    setSaving(true);
    setFailed(null);
    try {
      await saveProfileDetails(clean);
      showToast("Profile saved.", "success");
      leave();
    } catch (cause) {
      if (cause instanceof ProfileInputError && (cause.reason === "handle_taken" || cause.reason === "invalid_handle")) {
        setErrors({ handle: profileInputMessage(cause.reason) });
      } else if (cause instanceof ProfileInputError && cause.reason === "invalid_display_name") {
        setErrors({ displayName: profileInputMessage(cause.reason) });
      } else {
        setFailed("Couldn't save your profile. Try again.");
      }
    } finally {
      setSaving(false);
    }
  };

  const seed = form.handle || user?.handle || "you";

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]} testID="profile-management">
      <Header title="Edit profile" onBack={back} testID="profile-management-header" />
      <KeyboardAwareScrollView bottomOffset={64} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.photo}>
          <Pressable onPress={() => setPhotoOpen(true)} accessibilityRole="button" accessibilityLabel={form.avatarUri ? "Change profile photo" : "Add a profile photo"} testID="profile-photo-open">
            <ProfileAvatar name={form.displayName || "You"} seed={seed} uri={form.avatarUri} size={96} testID="profile-management-avatar" />
            <View style={styles.cameraBadge} accessible={false}>
              <Ionicons name="camera" size={16} color={color.onPrimary} />
            </View>
          </Pressable>
          <Button label={form.avatarUri ? "Change photo" : "Add photo"} variant="link" size="sm" onPress={() => setPhotoOpen(true)} testID="profile-photo-change" />
          {photoError ? (
            <View style={styles.photoError} accessibilityRole="alert" testID="profile-photo-error">
              <AppText variant="meta" tone="error" align="center">{photoError}</AppText>
              {photoError.includes("Settings") && Platform.OS !== "web" ? (
                <Button label="Open Settings" variant="link" size="sm" onPress={() => void Linking.openSettings()} testID="profile-photo-settings" />
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.group}>
          <FormField label="Name" value={form.displayName} onChange={(value) => set("displayName", value)} maxLength={NAME_MAX} autoCapitalize="words" error={errors.displayName} testID="profile-field-name" />
          <FormField
            label="Handle"
            value={form.handle}
            onChange={(value) => set("handle", handleFromInput(value))}
            maxLength={24}
            autoCapitalize="none"
            error={errors.handle}
            hint={`beathub.app/@${form.handle || "handle"} · letters, numbers and _`}
            testID="profile-field-handle"
          />
          <FormField
            label="Bio"
            value={form.bio}
            onChange={(value) => set("bio", value)}
            placeholder="What you make, where you're based"
            maxLength={BIO_MAX}
            multiline
            hint={`${form.bio.length}/${BIO_MAX}`}
            testID="profile-field-bio"
          />
        </View>

        <View style={styles.group}>
          <AppText variant="meta" tone="secondary">Links</AppText>
          <LinkRow
            icon="musical-notes-outline"
            title="Music links"
            detail={links.length ? links.map(({ spec }) => spec.label).join(", ") : "Spotify, Apple Music, SoundCloud, YouTube"}
            badge="Not verified"
            onPress={() => setLinksOpen(true)}
            testID="profile-management-links"
          />
        </View>

        <View style={styles.card} testID="profile-caveats">
          <AppText variant="heading">How profiles work</AppText>
          <Caveat
            icon="person-circle-outline"
            title="One profile for everyone"
            detail="Post beats, record demos, sell in the Shop and buy from the same profile. There is no artist or producer switch."
            testID="profile-caveat-one-profile"
          />
          <Caveat
            icon="shield-outline"
            title="Music links aren't verified yet"
            detail="Links show as you enter them and open the page they point to. A verification step comes later, and you may be asked to confirm your links then."
            testID="profile-caveat-links"
          />
          <Caveat
            icon="phone-portrait-outline"
            title={live ? "Photo and bio stay on this device" : "Saved on this device"}
            detail={live
              ? "Name and handle update your account. Your photo and bio are kept on this phone for now, so other people don't see them yet."
              : "This beta keeps your profile on this phone. Other people don't see your photo or bio yet."}
            testID="profile-caveat-device"
          />
        </View>

        {failed ? (
          <View accessibilityRole="alert" testID="profile-save-error">
            <AppText variant="caption" tone="error">{failed}</AppText>
          </View>
        ) : null}
      </KeyboardAwareScrollView>
      <FooterBar style={styles.footer}>
        <Button label={failed ? "Try again" : "Save changes"} icon="checkmark" fullWidth loading={saving} disabled={!dirty} onPress={() => void save()} testID="profile-save" />
      </FooterBar>

      <ModalSheet
        visible={photoOpen}
        onRequestClose={() => setPhotoOpen(false)}
        onDismissed={() => {
          const run = afterPhotoSheet.current;
          afterPhotoSheet.current = null;
          run?.();
        }}
        label="Profile photo"
        testID="profile-photo-sheet"
      >
        <AppText variant="heading" style={styles.sheetTitle}>Profile photo</AppText>
        <SheetRow icon="images-outline" label="Choose from library" onPress={() => photoAction(() => void pick("library"))} testID="profile-photo-library" />
        {Platform.OS !== "web" ? (
          <SheetRow icon="camera-outline" label="Take photo" onPress={() => photoAction(() => void pick("camera"))} testID="profile-photo-camera" />
        ) : null}
        {form.avatarUri ? (
          <SheetRow icon="trash-outline" label="Remove photo" tone="danger" onPress={() => photoAction(() => set("avatarUri", null))} testID="profile-photo-remove" />
        ) : null}
      </ModalSheet>

      <ModalSheet
        visible={discardOpen}
        onRequestClose={() => setDiscardOpen(false)}
        onDismissed={() => {
          const run = afterDiscardSheet.current;
          afterDiscardSheet.current = null;
          run?.();
        }}
        label="Discard changes?"
        testID="profile-discard-sheet"
      >
        <View style={styles.sheetTitle}>
          <AppText variant="heading">Discard changes?</AppText>
          <AppText variant="caption" tone="secondary">Your edits to this profile won&apos;t be saved.</AppText>
        </View>
        <SheetRow icon="trash-outline" label="Discard" tone="danger" onPress={() => { afterDiscardSheet.current = leave; setDiscardOpen(false); }} testID="profile-discard" />
        <SheetRow icon="create-outline" label="Keep editing" onPress={() => setDiscardOpen(false)} testID="profile-keep-editing" />
      </ModalSheet>

      <EditLinksSheet visible={linksOpen} onClose={() => setLinksOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  content: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.lg },
  photo: { alignItems: "center", gap: spacing.xs },
  cameraBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.primary,
    borderWidth: 2,
    borderColor: color.canvas,
  },
  photoError: { alignItems: "center", gap: spacing.xs },
  group: { gap: spacing.md },
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: spacing.md },
  rowIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: color.panel },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, borderWidth: layout.controlBorder, borderColor: color.outline },
  card: { gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: color.panel },
  caveat: { flexDirection: "row", gap: spacing.md },
  caveatIcon: { marginTop: 1 },
  caveatText: { flex: 1, gap: 2 },
  footer: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.sm },
  sheetTitle: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm, gap: spacing.xs },
});
