// Disconnects BeatHUB from a person's Apple account just before their account is deleted. Apple
// expects this from apps that offer Sign in with Apple (TN3194). The app sends the single-use
// authorization code from the confirmation it just asked for, so no Apple token is ever stored.

export interface Env {
  SUPABASE_URL?: string;
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  /** The .p8 key from the Apple Developer account, PEM encoded. */
  APPLE_PRIVATE_KEY?: string;
  /** The iOS bundle identifier. */
  APPLE_CLIENT_ID?: string;
}

const APPLE = "https://appleid.apple.com";

const base64url = (data: string | ArrayBuffer) => {
  const bytes =
    typeof data === "string"
      ? new TextEncoder().encode(data)
      : new Uint8Array(data);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

/** The short-lived ES256 token that identifies the app to Apple. */
async function clientSecret(env: Required<Env>, now: number): Promise<string> {
  const der = Uint8Array.from(
    atob(env.APPLE_PRIVATE_KEY.replace(/-----[^-]+-----|\s|\\n/g, "")),
    (char) => char.charCodeAt(0),
  );
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const claims = {
    iss: env.APPLE_TEAM_ID,
    iat: now,
    exp: now + 300,
    aud: APPLE,
    sub: env.APPLE_CLIENT_ID,
  };
  const unsigned = `${base64url(JSON.stringify({ alg: "ES256", kid: env.APPLE_KEY_ID }))}.${base64url(JSON.stringify(claims))}`;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(unsigned),
  );
  return `${unsigned}.${base64url(signature)}`;
}

const reply = (status: number, code: string) =>
  new Response(JSON.stringify({ code }), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });

export async function handle(
  request: Request,
  env: Env,
  send: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== "POST") return reply(405, "method_not_allowed");
  const authorization = request.headers.get("authorization");
  const apikey = request.headers.get("apikey");
  if (!authorization || !apikey) return reply(401, "forbidden");
  if (
    !env.SUPABASE_URL ||
    !env.APPLE_TEAM_ID ||
    !env.APPLE_KEY_ID ||
    !env.APPLE_PRIVATE_KEY ||
    !env.APPLE_CLIENT_ID
  ) {
    return reply(503, "not_configured");
  }
  const body = await request.json().catch(() => null);
  const code = body?.authorizationCode;
  if (typeof code !== "string" || !code || code.length > 2000)
    return reply(400, "invalid_code");

  try {
    const me = await send(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: { authorization, apikey },
    });
    if (!me.ok) return reply(401, "forbidden");
    const { identities } = await me.json();
    const appleId = identities?.find(
      (identity: { provider: string }) => identity.provider === "apple",
    )?.identity_data?.sub;
    if (!appleId) return reply(403, "forbidden");

    const credentials = {
      client_id: env.APPLE_CLIENT_ID,
      client_secret: await clientSecret(
        env as Required<Env>,
        Math.floor(Date.now() / 1000),
      ),
    };
    const exchange = await send(`${APPLE}/auth/token`, {
      method: "POST",
      body: new URLSearchParams({
        ...credentials,
        code,
        grant_type: "authorization_code",
      }),
    });
    if (!exchange.ok) return reply(422, "invalid_code");
    const tokens = await exchange.json();
    // The code must belong to the signed-in person. Apple sent this token directly, so its payload is trusted.
    const payload = tokens.id_token
      .split(".")[1]
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    if (JSON.parse(atob(payload)).sub !== appleId)
      return reply(403, "forbidden");

    const revoked = await send(`${APPLE}/auth/revoke`, {
      method: "POST",
      body: new URLSearchParams({
        ...credentials,
        token: tokens.refresh_token,
        token_type_hint: "refresh_token",
      }),
    });
    return revoked.ok ? reply(200, "revoked") : reply(502, "unavailable");
  } catch {
    return reply(502, "unavailable");
  }
}
