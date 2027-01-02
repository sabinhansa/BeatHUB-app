import { createHash, randomUUID } from "node:crypto";
import { createWriteStream, openAsBlob } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { probe, Rejection } from "./probe.mjs";
import { processUpload } from "./process.mjs";

const { SUPABASE_API, INGEST_SECRET_KEY, INGEST_PUBLIC_KEY } = process.env;
if (!SUPABASE_API || !INGEST_SECRET_KEY || !INGEST_PUBLIC_KEY)
  throw new Error("Missing ingest configuration");

const workdir = process.env.INGEST_WORKDIR ?? tmpdir();

async function call(route, options, timeout = 10000) {
  return fetch(SUPABASE_API + route, {
    ...options,
    signal: AbortSignal.timeout(timeout),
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
  no_sound: 422,
  beat_unavailable: 422,
  upload_expired: 410,
  rate_limited: 429,
  forbidden: 403,
  revoked: 403,
  not_invited: 403,
  unavailable: 503,
};

// Requests carry a bearer token and never a cookie, so any origin may call the service.
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "PUT",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-max-age": "86400",
};

function respond(res, result) {
  res.writeHead(status[result.code] ?? 200, {
    ...cors,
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

async function receive(req, path, bytes) {
  const timer = setTimeout(() => req.destroy(), 240000);
  let size = 0;
  try {
    await pipeline(
      req,
      async function* (source) {
        for await (const part of source) {
          size += part.length;
          if (size > bytes) throw new Rejection("too_large");
          yield part;
        }
      },
      createWriteStream(path),
    );
    if (size !== bytes) throw new Rejection("invalid_media");
  } finally {
    clearTimeout(timer);
  }
}

async function fileDigest(path) {
  const hash = createHash("sha256");
  const file = await open(path);
  try {
    for await (const part of file.createReadStream({ autoClose: false }))
      hash.update(part);
  } finally {
    await file.close();
  }
  return hash.digest("hex");
}

const objectRoute = (scope, { bucket, path }) =>
  `/storage/v1/object/${scope}${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;

async function store(target, file) {
  const response = await call(
    objectRoute("", target),
    {
      method: "POST",
      headers: {
        apikey: INGEST_SECRET_KEY,
        "content-type": file.contentType,
        // Only profile photos have a public, never reused address that a phone may keep.
        "cache-control":
          target.bucket === "sandbox-avatars"
            ? "max-age=31536000"
            : "max-age=0",
      },
      body: await openAsBlob(file.local, { type: file.contentType }),
    },
    120000,
  );
  await response.body?.cancel();
  if (!response.ok) throw new Error("Storage write failed");
}

async function fetchBeat(source, path) {
  if (!source) throw new Rejection("beat_unavailable");
  const response = await call(
    objectRoute("authenticated/", source),
    { headers: { apikey: INGEST_SECRET_KEY } },
    60000,
  );
  if (!response.ok) throw new Error("Beat preview could not be read");
  await pipeline(Readable.fromWeb(response.body), createWriteStream(path));
  return { path, mime: response.headers.get("content-type").split(";")[0] };
}

// One conversion at a time. A video uses every core it can get, and a queue is faster than sharing.
let conversions = Promise.resolve();
function convert(job) {
  const run = conversions.then(() => processUpload(job));
  conversions = run.catch(() => {});
  return run;
}

async function processed(req, res, id, query) {
  const authorization = req.headers.authorization;
  if (!/^Bearer [A-Za-z0-9_.-]+$/i.test(authorization ?? ""))
    return { code: "forbidden" };
  const length = req.headers["content-length"];
  const mime = req.headers["content-type"];
  if (!/^\d{1,10}$/.test(length ?? "") || !mime)
    return { code: "invalid_media" };
  const size = Number(length);
  if (size > 2147483647) return { code: "too_large" };
  let options;
  try {
    options = JSON.parse(query.get("options") ?? "{}");
  } catch {
    return { code: "invalid_media" };
  }

  const booking = await rpc(
    "reserve_media_job_v1",
    {
      upload_id: id,
      upload_kind: query.get("kind"),
      filename: query.get("filename"),
      mime,
      size_bytes: size,
      options,
    },
    authorization,
  );
  if (!booking.owner) return booking;
  const attempt = {
    actor: booking.owner,
    upload_id: id,
    attempt_id: randomUUID(),
  };
  const ticket = await rpc("claim_media_job_v1", attempt);
  if (!ticket.outputs) return ticket;
  const finish = (outcome) =>
    rpc("finish_media_job_v1", { ...attempt, outcome });
  let directory;
  try {
    if (size > ticket.max_bytes) throw new Rejection("too_large");
    directory = await mkdtemp(join(workdir, "beathub-job-"));
    const path = join(directory, "upload");
    if (req.headers.expect === "100-continue") res.writeContinue();
    await receive(req, path, size);
    // From here the job finishes even if the phone goes away. Its next attempt gets the result.
    const { withBeat, beatId, beatVolume } = ticket.options;
    const wantsBeat =
      ticket.kind === "take" ? withBeat : beatId && beatVolume !== 0;
    const beat = wantsBeat
      ? await fetchBeat(ticket.beat, join(directory, "beat"))
      : undefined;
    const files = await convert({ path, mime, directory, ticket, beat });
    const outcome = {};
    for (const [role, target] of Object.entries(ticket.outputs)) {
      const file = files[role];
      await store(target, file);
      const { local, ...metadata } = file;
      outcome[role] = { ...metadata, sha256: await fileDigest(local) };
    }
    return await finish({ files: outcome });
  } catch (error) {
    if (error instanceof Rejection) return finish({ code: error.message });
    await finish(null);
    throw error;
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true });
  }
}

let sweeping = false;
async function sweep() {
  if (sweeping) return;
  sweeping = true;
  try {
    const entries = [
      ...(await rpc("sweep_sandbox_uploads_v1", {})),
      ...(await rpc("sweep_media_jobs_v1", {})),
    ];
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
  const [, route, id] =
    url.pathname.match(
      /^\/(uploads|media)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i,
    ) ?? [];
  if (req.method === "OPTIONS" && id) {
    res.writeHead(204, cors).end();
    return;
  }
  if (req.method !== "PUT" || !id) {
    res.writeHead(404, { connection: "close" }).end();
    return;
  }
  if (active >= 8) return respond(res, { code: "unavailable", retry_after: 1 });
  active++;
  try {
    const handler = route === "media" ? processed : upload;
    respond(res, await handler(req, res, id, url.searchParams));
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
  // Each route bounds its own body. Full beats and videos over mobile data need minutes.
  { headersTimeout: 5000, requestTimeout: 250000 },
  handle,
);
server.on("checkContinue", handle);
server.listen(Number(process.env.PORT ?? 8080));
setInterval(sweep, 15000).unref();
void sweep();
