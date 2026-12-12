import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { ingestUrl, ok } from "./sandbox-local.mjs";

export function uploadId(label) {
  const hash = createHash("sha256").update(label).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export async function trustedUpload(
  sb,
  filename,
  mime,
  body,
  kind = "beat",
  id = uploadId(filename),
) {
  assert.ok(ingestUrl, "Run trusted uploads with the disposable playground.");
  const { session } = ok(await sb.auth.getSession());
  const query = new URLSearchParams({ filename, kind });
  const response = await fetch(`${ingestUrl}/uploads/${id}?${query}`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${session.access_token}`,
      "content-type": mime,
    },
    body,
    signal: AbortSignal.timeout(75000),
  });
  return {
    status: response.status,
    ...(await response.json()),
    retryHeader: response.headers.get("retry-after"),
  };
}
