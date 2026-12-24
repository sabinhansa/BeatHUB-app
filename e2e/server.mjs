// One address for the whole app during end-to-end tests: the local Supabase stack, the payments
// function with the Stripe stand-in, and the exported web app. Nothing leaves this machine.
//
//   BEATHUB_LOCAL_PUBLISHABLE_KEY, BEATHUB_LOCAL_SECRET_KEY   keys of the disposable stack
//   E2E_WEB_DIR                                              output of `expo export -p web`
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { extname, join, normalize } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import {
  servePayments,
  StripeStub,
} from "../apps/web-dashboard/scripts/payments-local.mjs";
import {
  localUrl,
  playground,
} from "../apps/web-dashboard/scripts/playground-targets.mjs";

export const API_PORT = 54800;
export const WEB_PORT = 54801;
export const apiUrl = localUrl(API_PORT);
export const webUrl = localUrl(WEB_PORT);
const FUNCTIONS = "/functions/v1/payments/";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".mp4": "video/mp4",
  ".wav": "audio/wav",
};

async function readAll(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function serveApp(directory) {
  return createServer((request, response) => {
    const { pathname } = new URL(request.url, webUrl);
    const wanted = normalize(join(directory, decodeURIComponent(pathname)));
    const found =
      wanted.startsWith(directory) &&
      existsSync(wanted) &&
      statSync(wanted).isFile();
    const file = found ? wanted : join(directory, "index.html");
    response.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    });
    createReadStream(file).pipe(response);
  });
}

/** A taken port fails here, with its number. Unheard, the error would leave the tests waiting. */
const listen = (server, port) =>
  new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });

/** Starts everything and resolves to the controls a test needs. */
export async function startServers({ webDir, publishableKey, secretKey }) {
  if (!webDir || !publishableKey || !secretKey)
    throw new Error("Set E2E_WEB_DIR and both keys of the local stack first.");
  const supabase = new URL(localUrl(playground.api));
  const stub = await new StripeStub().start();
  const payments = await servePayments({
    supabaseUrl: supabase.origin,
    secretKey,
    stub,
    env: {
      APP_RETURN_URLS: `beathub://,${webUrl}/`,
      PAYMENTS_PUBLIC_URL: `${apiUrl}${FUNCTIONS.slice(0, -1)}`,
    },
  });

  const api = createServer(async (request, response) => {
    try {
      if (request.url.startsWith(FUNCTIONS)) {
        const body = await readAll(request);
        const answer = await payments.call(
          request.url.slice(FUNCTIONS.length),
          {
            method: request.method,
            headers: request.headers,
            redirect: "manual",
            ...(body.length && { body }),
          },
        );
        response.writeHead(answer.status, Object.fromEntries(answer.headers));
        if (!answer.body) return response.end();
        return Readable.fromWeb(answer.body).pipe(response);
      }
      const upstream = httpRequest(
        {
          host: supabase.hostname,
          port: supabase.port,
          method: request.method,
          path: request.url,
          headers: request.headers,
        },
        (answer) => {
          response.writeHead(answer.statusCode, answer.headers);
          answer.pipe(response);
        },
      );
      upstream.on("error", () => response.writeHead(502).end());
      request.pipe(upstream);
    } catch (error) {
      console.error(`e2e gateway: ${error.message}`);
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });
  // Realtime uses a websocket.
  api.on("upgrade", (request, socket, head) => {
    const upstream = httpRequest({
      host: supabase.hostname,
      port: supabase.port,
      path: request.url,
      headers: request.headers,
    });
    upstream.on("upgrade", (answer, remote, remoteHead) => {
      const headers = Object.entries(answer.headers)
        .map(([name, value]) => `${name}: ${value}`)
        .join("\r\n");
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers}\r\n\r\n`);
      if (remoteHead.length) socket.write(remoteHead);
      if (head.length) remote.write(head);
      remote.pipe(socket).pipe(remote);
      remote.on("error", () => socket.destroy());
      socket.on("error", () => remote.destroy());
    });
    upstream.on("response", () => socket.destroy());
    upstream.on("error", () => socket.destroy());
    upstream.end();
  });
  const app = serveApp(normalize(webDir));
  try {
    await Promise.all([listen(api, API_PORT), listen(app, WEB_PORT)]);
  } catch (error) {
    for (const server of [api, app]) server.close();
    stub.stop();
    throw error;
  }

  return {
    publishableKey,
    stub,
    payments,
    /** What Stripe's page does once somebody pays: take the money, tell the server, send them back. */
    async pay(sessionId) {
      const { session } = stub.pay(sessionId);
      const { status } = await payments.event({
        object: "event",
        type: "checkout.session.completed",
        data: { object: session },
      });
      if (status !== 200) throw new Error(`The payment event got ${status}`);
      return session.success_url;
    },
    /** Stripe finished checking a seller. */
    async approveSeller(accountId) {
      stub.accounts.get(accountId).ready = true;
      await payments.event({
        object: "v2.core.event",
        type: "v2.core.account[configuration.recipient].capability_status_updated",
        related_object: { id: accountId, type: "v2.core.account" },
      });
    },
    async stop() {
      api.closeAllConnections();
      app.closeAllConnections();
      await Promise.all([api, app].map((s) => new Promise((r) => s.close(r))));
      stub.stop();
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await startServers({
    webDir: process.env.E2E_WEB_DIR,
    publishableKey: process.env.BEATHUB_LOCAL_PUBLISHABLE_KEY,
    secretKey: process.env.BEATHUB_LOCAL_SECRET_KEY,
  });
  console.log(`App ${webUrl}  API ${apiUrl}`);
}
