import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { probe, Rejection } from "./probe.mjs";

const { SUPABASE_API, INGEST_SECRET_KEY, INGEST_PUBLIC_KEY } = process.env;
if (!SUPABASE_API || !INGEST_SECRET_KEY || !INGEST_PUBLIC_KEY)
  throw new Error("Missing ingest configuration");

async function call(route, options) {
  return fetch(SUPABASE_API + route, {
    ...options,
    signal: AbortSignal.timeout(10000),
  });
}

async function rpc(name, args, authorization) {
  const response = await call("/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: authorization ? INGEST_PUBLIC_KEY : INGEST_SECRET_KEY,
      ...(authorization && { authorization }),
      "content-type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const data = await response.json();
  if (response.ok) return data;
  if (!authorization) throw new Error("Database transition failed");
  if (data.code === "42501")
    return {
      code: ["not_invited", "revoked"].includes(data.message)
        ? data.message
        : "forbidden",
    };
  if ([401, 403].includes(response.status)) return { code: "forbidden" };
  throw new Error("Database admission failed");
}

const status = {
  unsupported_media: 415,
  too_large: 413,
  too_long: 422,
  invalid_media: 422,
  upload_expired: 410,
  rate_limited: 429,
  forbidden: 403,
  revoked: 403,
  not_invited: 403,
  unavailable: 503,
};

function respond(res, result) {
  res.writeHead(status[result.code] ?? 200, {
    "content-type": "application/json",
    "cache-control": "no-store",
    connection: "close",
    ...(result.retry_after && { "retry-after": result.retry_after }),
  });
  res.end(JSON.stringify(result));
}

async function readUpload(req, bytes) {
  const timer = setTimeout(() => req.destroy(), 20000);
  try {
    const parts = [];
    let size = 0;
    for await (const part of req) {
      size += part.length;
      if (size > bytes) throw new Rejection("too_large");
      parts.push(part);
    }
    if (size !== bytes) throw new Rejection("invalid_media");
    return Buffer.concat(parts, size);
  } finally {
    clearTimeout(timer);
  }
}

const digest = (algorithm, body) =>
  createHash(algorithm).update(body).digest("hex");

async function putObject(ticket, body, mime, sha256) {
  const path = ticket.path.split("/").map(encodeURIComponent).join("/");
  const route = `/storage/v1/object/${ticket.bucket}/${path}`;
  const response = await call(route, {
    method: "POST",
    headers: {
      apikey: INGEST_SECRET_KEY,
      "content-type": mime,
      "cache-control": "max-age=0",
    },
    body,
  });
  if (response.ok) {
    await response.body?.cancel();
    return;
  }
  const error = await response.json();
  if (response.status !== 409 && error.statusCode !== "409")
    throw new Error("Storage write failed");
  // A worker can stop between storing bytes and committing the manifest.
  const existing = await call(
    `/storage/v1/object/authenticated/${ticket.bucket}/${path}`,
    {
      headers: { apikey: INGEST_SECRET_KEY },
    },
  );
  if (!existing.ok) throw new Error("Stored upload could not be recovered");
  if (
    Number(existing.headers.get("content-length")) !== body.length ||
    digest("sha256", Buffer.from(await existing.arrayBuffer())) !== sha256
  )
    throw new Rejection("invalid_media");
}

async function upload(req, res, id, query) {
  const authorization = req.headers.authorization;
  if (!/^Bearer [A-Za-z0-9_.-]+$/i.test(authorization ?? ""))
    return { code: "forbidden" };
  const length = req.headers["content-length"];
  const mime = req.headers["content-type"];
  if (!/^\d+$/.test(length ?? "") || !mime) return { code: "invalid_media" };
  const size = Number(length);
  if (size > 2147483647) return { code: "too_large" };

  const booking = await rpc(
    "reserve_sandbox_upload_v1",
    {
      upload_id: id,
      post_kind: query.get("kind"),
      filename: query.get("filename"),
      mime,
      size_bytes: size,
    },
    authorization,
  );
  if (!booking.owner) return booking;
  const attempt = {
    actor: booking.owner,
    upload_id: id,
    attempt_id: randomUUID(),
  };
  const ticket = await rpc("claim_sandbox_upload_v1", attempt);
  if (!ticket.path) return ticket;
  const finish = (outcome) =>
    rpc("finish_sandbox_upload_v1", { ...attempt, outcome });
  try {
    if (size > ticket.max_bytes) throw new Rejection("too_large");
    if (req.headers.expect === "100-continue") res.writeContinue();
    const body = await readUpload(req, size);
    const metadata = await probe(body, mime, ticket);
    const sha256 = digest("sha256", body);
    await putObject(ticket, body, mime, sha256);
    return await finish({ ...metadata, sha256, etag: digest("md5", body) });
  } catch (error) {
    if (error instanceof Rejection) return finish({ code: error.message });
    await finish(null);
    throw error;
  }
}

let sweeping = false;
async function sweep() {
  if (sweeping) return;
  sweeping = true;
  try {
    const entries = await rpc("sweep_sandbox_uploads_v1", {});
    for (const bucket of new Set(entries.map((entry) => entry.bucket))) {
      const response = await call(`/storage/v1/object/${bucket}`, {
        method: "DELETE",
        headers: {
          apikey: INGEST_SECRET_KEY,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          prefixes: entries
            .filter((entry) => entry.bucket === bucket)
            .map((entry) => entry.path),
        }),
      });
      if (!response.ok) throw new Error("Storage sweep failed");
      await response.body?.cancel();
    }
  } catch {
    console.error("Ingest cleanup failed. The next sweep will retry.");
  } finally {
    sweeping = false;
  }
}

let active = 0;
async function handle(req, res) {
  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch {
    return respond(res, { code: "invalid_media" });
  }
  if (req.method === "GET" && url.pathname === "/health")
    return respond(res, { status: "ready" });
  const id = url.pathname.match(
    /^\/uploads\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i,
  )?.[1];
  if (req.method !== "PUT" || !id) {
    res.writeHead(404, { connection: "close" }).end();
    return;
  }
  if (active >= 8) return respond(res, { code: "unavailable", retry_after: 1 });
  active++;
  try {
    respond(res, await upload(req, res, id, url.searchParams));
  } catch {
    if (!res.destroyed && !res.writableEnded) {
      console.error("Ingest attempt failed before committing a result.");
      respond(res, { code: "unavailable", retry_after: 1 });
    }
  } finally {
    active--;
  }
}

const server = createServer(
  { headersTimeout: 5000, requestTimeout: 25000 },
  handle,
);
server.on("checkContinue", handle);
server.listen(8080);
setInterval(sweep, 15000).unref();
void sweep();
