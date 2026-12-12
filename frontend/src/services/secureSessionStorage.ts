import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/** Storage contract supabase-js expects for the auth session. */
export interface AuthStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

// SecureStore values are limited (about 2 KB on some platforms), and a session is larger, so values are chunked.
const CHUNK = 1800;
const countKey = (key: string) => `${key}.n`;
const chunkKey = (key: string, index: number) => `${key}.${index}`;

/**
 * Secure-store backed session storage. Tokens are never written to AsyncStorage or localStorage.
 * Where no secure store exists (web), the session lives in memory only and is lost on reload.
 */
export function createSecureSessionStorage(store: Pick<typeof SecureStore, "getItemAsync" | "setItemAsync" | "deleteItemAsync"> = SecureStore): AuthStorage {
  const removeItem = async (key: string) => {
    const count = Number(await store.getItemAsync(countKey(key)));
    for (let i = 0; i < (Number.isInteger(count) ? count : 0); i += 1) await store.deleteItemAsync(chunkKey(key, i));
    await store.deleteItemAsync(countKey(key));
  };
  return {
    async getItem(key) {
      const count = Number(await store.getItemAsync(countKey(key)));
      if (!Number.isInteger(count) || count < 1) return null;
      let value = "";
      for (let i = 0; i < count; i += 1) {
        const part = await store.getItemAsync(chunkKey(key, i));
        if (part === null) return null;
        value += part;
      }
      return value;
    },
    async setItem(key, value) {
      await removeItem(key);
      const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, "g")) ?? [];
      for (let i = 0; i < parts.length; i += 1) await store.setItemAsync(chunkKey(key, i), parts[i]);
      await store.setItemAsync(countKey(key), String(parts.length));
    },
    removeItem,
  };
}

export function createMemorySessionStorage(): AuthStorage {
  const map = new Map<string, string>();
  return {
    getItem: async (key) => map.get(key) ?? null,
    setItem: async (key, value) => { map.set(key, value); },
    removeItem: async (key) => { map.delete(key); },
  };
}

export function defaultSessionStorage(): AuthStorage {
  return Platform.OS === "web" ? createMemorySessionStorage() : createSecureSessionStorage();
}
