// Apple is stubbed: this checks what the function sends and refuses, not Apple's side.
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { test } from "node:test";
import { handle } from "../supabase/functions/apple-revoke/handler.ts";

const { privateKey, publicKey } = generateKeyPairSync("ec", {
  namedCurve: "P-256",
});
const env = {
  SUPABASE_URL: "https://project.test",
  APPLE_TEAM_ID: "TEAM",
  APPLE_KEY_ID: "KEY",
  APPLE_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }),
  APPLE_CLIENT_ID: "app.test",
};
const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (value) => JSON.parse(Buffer.from(value, "base64url"));

function stub({ sub = "apple-1", user = 200, token = 200, revoke = 200 } = {}) {
  const calls = [];
  const send = async (url, init) => {
    calls.push([url, init?.body && Object.fromEntries(init.body)]);
    if (url.endsWith("/user"))
      return Response.json(
        {
          identities: [
            { provider: "apple", identity_data: { sub: "apple-1" } },
          ],
        },
        { status: user },
      );
    if (url.endsWith("/token"))
      return Response.json(
        { refresh_token: "refresh-1", id_token: `x.${encode({ sub })}.y` },
        { status: token },
      );
    return new Response(null, { status: revoke });
  };
  return { calls, send };
}
const request = (body = { authorizationCode: "code-1" }, headers = {}) =>
  new Request("https://project.test/functions/v1/apple-revoke", {
    method: "POST",
    headers: { authorization: "Bearer jwt", apikey: "key", ...headers },
    body: JSON.stringify(body),
  });
const run = async (options, req = request(), settings = env) => {
  const { calls, send } = stub(options);
  const response = await handle(req, settings, send);
  return { status: response.status, ...(await response.json()), calls };
};

test("exchanges the code, then revokes the refresh token with a valid client secret", async () => {
  const { status, calls } = await run();
  assert.equal(status, 200);
  assert.deepEqual(
    calls.map(([url]) => url),
    [
      "https://project.test/auth/v1/user",
      "https://appleid.apple.com/auth/token",
      "https://appleid.apple.com/auth/revoke",
    ],
  );
  assert.equal(calls[1][1].code, "code-1");
  assert.equal(calls[2][1].token, "refresh-1");
  const [header, claims, signature] = calls[2][1].client_secret.split(".");
  assert.deepEqual(decode(header), { alg: "ES256", kid: "KEY" });
  const { iss, sub, aud } = decode(claims);
  assert.deepEqual(
    [iss, sub, aud],
    ["TEAM", "app.test", "https://appleid.apple.com"],
  );
  assert.ok(
    verify(
      "sha256",
      Buffer.from(`${header}.${claims}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    ),
  );
});

test("refuses a code that belongs to another Apple account", async () => {
  const { status, calls } = await run({ sub: "apple-2" });
  assert.equal(status, 403);
  assert.equal(calls.length, 2, "nothing is revoked");
});

test("reports each failure without revoking", async () => {
  assert.equal((await run({ user: 401 })).status, 401);
  assert.equal((await run({ token: 400 })).code, "invalid_code");
  assert.equal((await run({ revoke: 500 })).status, 502);
  assert.equal((await run({}, request({}))).status, 400);
  assert.equal(
    (await run({}, request(), { ...env, APPLE_KEY_ID: "" })).code,
    "not_configured",
  );
});
