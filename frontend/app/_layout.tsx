import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useCallback, useEffect, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useReducedMotion } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { FeedbackProvider } from "@/src/components/FeedbackProvider";
import { LaunchOverlay } from "@/src/components/launch/LaunchOverlay";
import { PaymentTabDone } from "@/src/components/shop/PaymentTabDone";
import { ToastProvider } from "@/src/components/ToastProvider";
import { useIconFonts } from "@/src/hooks/use-icon-fonts";
import { EntryProvider } from "@/src/auth/EntryContext";
import { LiveSessionBridge } from "@/src/auth/LiveSessionBridge";
import { RetirementGate } from "@/src/auth/RetirementGate";
import { isColdStart, launchHandoffReady, launchMotion, markLaunchPlayed } from "@/src/launch/launchDecision";
import { ARRIVED, DEEPER, SESSION, TASK } from "@/src/navigation/transitions";
import { PushBridge } from "@/src/notifications/PushBridge";
import { paymentTabResult } from "@/src/services/paymentPage";
import { AppProvider, useApp } from "@/src/store/AppContext";
import { DataProvider, useData } from "@/src/store/DataContext";
import { color } from "@/src/theme";

// Keep the native splash visible from cold start until icon fonts register.
// Required because @expo/vector-icons' componentDidMount fallback fires
// Font.loadAsync against a broken vendor path if any <Icon> mounts before
// the family is registered — which throws on Android Expo Go.
SplashScreen.preventAutoHideAsync();
// The launch overlay starts on the same frame as the native splash; a short fade hides any
// sub-pixel difference between the native and JS renders of the mark.
// Expo Go owns its splash and rejects setOptions, so only development and release builds set it.
if (Constants.executionEnvironment !== ExecutionEnvironment.StoreClient) SplashScreen.setOptions({ duration: 200, fade: true });
// Root view behind every screen and the Android navigation area: the Night Volt canvas.
void SystemUI.setBackgroundColorAsync(color.canvas).catch(() => undefined);

/** Plays the launch animation once per process, over whatever route the session resolves to. */
function LaunchGate() {
  const { ready: appReady, user } = useApp();
  const { ready: dataReady, loadedUserId, error: dataError, sandboxAuth, sandboxSession } = useData();
  // Live mode (issue 42) also waits for the stored sandbox session to resolve, and then for the
  // signed-in profile's data. Fixture mode keeps the original decision exactly.
  const live = sandboxAuth !== null;
  const sessionReady = appReady && (!live || sandboxSession !== null);
  const userId = live ? (sandboxSession?.status === "signed_in" ? sandboxSession.profile.id : null) : user?.id ?? null;
  // Hand off once the destination can render: session hydrated and the restored user's local data
  // loaded (or failed, in which case the destination shows its recoverable error state).
  const ready = launchHandoffReady({ sessionReady, userId, dataReady, loadedUserId, dataError });
  const reduceMotion = useReducedMotion();
  const [motion] = useState(() => launchMotion({ coldStart: isColdStart(), reduceMotion }));
  const [visible, setVisible] = useState(motion !== "none");
  const finish = useCallback(() => {
    markLaunchPlayed();
    setVisible(false);
  }, []);
  if (!visible || motion === "none") return null;
  return <LaunchOverlay motion={motion} ready={ready} onDone={finish} />;
}

export default function RootLayout() {
  const [iconsLoaded, iconsError] = useIconFonts();
  // Web only: Stripe's tab has come back, and the app is still open in the tab that started it.
  const [paymentTab] = useState(paymentTabResult);
  // All copy and the wordmark logotype use the platform system sans (src/theme/tokens.ts), so only
  // the icon fonts need to load.
  const ready = iconsLoaded || iconsError;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  if (paymentTab) return <PaymentTabDone result={paymentTab} />;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.canvas }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <BottomSheetModalProvider>
            <AppProvider>
              <DataProvider>
                <ToastProvider>
                  <FeedbackProvider>
                    <EntryProvider>
                      <StatusBar style="light" />
                      <LiveSessionBridge />
                      <PushBridge />
                      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.canvas }, ...DEEPER }}>
                        <Stack.Screen name="index" options={SESSION} />
                        {/* The app itself fades in after sign-in. Opened from a profile (Message), it is one step deeper. */}
                        <Stack.Screen name="artist" options={({ navigation, route }) => (navigation.getState().routes[0]?.key === route.key ? SESSION : DEEPER)} />
                        <Stack.Screen name="profile/[id]" options={({ route }) => ((route.params as { arrived?: string } | undefined)?.arrived ? ARRIVED : DEEPER)} />
                        <Stack.Screen name="record/index" options={TASK} />
                        <Stack.Screen name="record/[id]" options={TASK} />
                        {/* A swipe back would drop a video in progress, so only its own buttons close it. */}
                        <Stack.Screen name="new-video" options={{ ...TASK, gestureEnabled: false }} />
                        <Stack.Screen name="beat-editor" options={TASK} />
                        <Stack.Screen name="shop/new" options={TASK} />
                      </Stack>
                      <RetirementGate />
                      <LaunchGate />
                    </EntryProvider>
                  </FeedbackProvider>
                </ToastProvider>
              </DataProvider>
            </AppProvider>
          </BottomSheetModalProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
