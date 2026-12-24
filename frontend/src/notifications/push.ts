// Push notifications on the phone. The native module loads only where push can work: not on the web,
// not in Expo Go, and not in a build without an Expo project id. Everywhere else the status stays
// "unsupported" and the app never asks for permission.
import type { DevicePushToken } from "expo-notifications";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

export type PushStatus = "unsupported" | "undetermined" | "granted" | "denied";
type Module = typeof import("expo-notifications");

const projectId = (): string | undefined => Constants.expoConfig?.extra?.eas?.projectId;

export function loadPush(): Module | null {
  if (Platform.OS === "web" || Constants.executionEnvironment === ExecutionEnvironment.StoreClient || !projectId()) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-notifications") as Module;
}

let status: PushStatus = "unsupported";
const listeners = new Set<() => void>();
const setStatus = (next: PushStatus) => {
  if (next === status) return;
  status = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const usePushStatus = (): PushStatus => useSyncExternalStore(subscribe, () => status, () => status);

const statusOf = ({ granted, canAskAgain }: { granted: boolean; canAskAgain: boolean }): PushStatus =>
  granted ? "granted" : canAskAgain ? "undetermined" : "denied";

/** Reads the permission without asking. Call it again when the app comes back from the phone's settings. */
export async function readPushStatus(): Promise<PushStatus> {
  const push = loadPush();
  setStatus(push ? statusOf(await push.getPermissionsAsync()) : "unsupported");
  return status;
}

/** Shows the system question. Call it only after the person tapped something that explains it. */
export async function askForPush(): Promise<PushStatus> {
  const push = loadPush();
  if (!push) return status;
  setStatus(statusOf(await push.requestPermissionsAsync()));
  return status;
}

/** The address Expo's push service knows this phone by. */
export async function pushToken(push: Module, devicePushToken?: DevicePushToken): Promise<string> {
  // Android shows nothing without a channel, and asks for permission only once one exists.
  if (Platform.OS === "android") {
    await push.setNotificationChannelAsync("default", { name: "Messages and activity", importance: push.AndroidImportance.HIGH });
  }
  return (await push.getExpoPushTokenAsync({ projectId: projectId(), devicePushToken })).data;
}

let showing: string | null = null;

/** Marks the conversation on screen, whose messages need no banner. Returns the way to unmark it. */
export function showingConversation(id: string): () => void {
  showing = id;
  return () => { if (showing === id) showing = null; };
}

/** Whether a push that arrives while the app is open should show a banner. */
export const deservesBanner = (data: Record<string, unknown> | undefined): boolean => !(data?.conversationId && data.conversationId === showing);
