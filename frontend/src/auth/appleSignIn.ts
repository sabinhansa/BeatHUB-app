import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { AppleCredential, SandboxRepositoryError } from "@/src/repositories/sandboxRepository";

/** Whether this device can show the system Sign in with Apple sheet. iOS only. */
export function useAppleAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let active = true;
    AppleAuthentication.isAvailableAsync().then((yes) => { if (active) setAvailable(yes); }, () => undefined);
    return () => { active = false; };
  }, []);
  return available;
}

/**
 * Opens the Apple sheet. Resolves null when the person closes it. Apple signs the hash of a one-time
 * nonce into the token and the server checks it against the raw value, so a stolen token can't be replayed.
 */
export async function requestAppleCredential(): Promise<AppleCredential | null> {
  const nonce = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  let result: AppleAuthentication.AppleAuthenticationCredential;
  try {
    result = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
  } catch (cause) {
    if ((cause as { code?: string }).code === "ERR_REQUEST_CANCELED") return null;
    throw new SandboxRepositoryError("not_found");
  }
  if (!result.identityToken) throw new SandboxRepositoryError("not_found");
  const name = [result.fullName?.givenName, result.fullName?.familyName].filter(Boolean).join(" ");
  return {
    appleUserId: result.user,
    identityToken: result.identityToken,
    nonce,
    authorizationCode: result.authorizationCode,
    fullName: name || null,
  };
}
