// Sends waiting pushes through Expo's push service, which passes them to Apple and Google.
// The database wakes this function (private.kick_push_v1). Contract: docs/messages.md.
type Env = Record<string, string | undefined>;
type Send = (url: string, init: RequestInit) => Promise<Response>;

interface Push {
  id: number;
  title: string;
  body: string;
  data: Record<string, unknown>;
  badge: number;
  tokens: string[];
}
interface Ticket {
  status: "ok" | "error";
  id?: string;
  details?: { error?: string };
}
interface Pending {
  id: string;
  token: string;
}

const EXPO = "https://exp.host/--/api/v2/push";
const BATCH = 100; // the most Expo takes in one request
const ROUNDS = 10;

async function sameSecret(given: string, wanted: string): Promise<boolean> {
  const digest = async (value: string) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    );
  const [a, b] = await Promise.all([digest(given), digest(wanted)]);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

export async function dispatch(
  request: Request,
  env: Env,
  send: Send = fetch,
): Promise<Response> {
  const {
    PUSH_DISPATCH_SECRET: secret,
    SUPABASE_URL: url,
    SUPABASE_SERVICE_ROLE_KEY: key,
  } = env;
  if (request.method !== "POST") return new Response(null, { status: 405 });
  if (!secret || !url || !key)
    return Response.json({ error: "not_configured" }, { status: 503 });
  if (!(await sameSecret(request.headers.get("x-push-secret") ?? "", secret)))
    return Response.json({ error: "forbidden" }, { status: 403 });

  const rpc = async (name: string, args: Record<string, unknown> = {}) => {
    const reply = await send(`${url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: key,
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(args),
    });
    if (!reply.ok) throw new Error(`${name} answered ${reply.status}`);
    const text = await reply.text();
    return text ? JSON.parse(text) : null;
  };
  const expo = async (path: string, body: unknown) => {
    const reply = await send(`${EXPO}/${path}`, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        ...(env.EXPO_ACCESS_TOKEN
          ? { authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` }
          : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!reply.ok) throw new Error(`Expo answered ${reply.status}`);
    return (await reply.json()).data;
  };

  let sent = 0;
  let failed = 0;
  try {
    for (let round = 0; round < ROUNDS; round += 1) {
      const pushes: Push[] = await rpc("claim_push_v1", { batch: 50 });
      if (!pushes.length) break;
      const queue = pushes.flatMap((push) =>
        push.tokens.map((token) => ({ push, token })),
      );
      const retry = new Set<number>();
      const tickets: Pending[] = [];
      const dead: string[] = [];
      for (let from = 0; from < queue.length; from += BATCH) {
        const part = queue.slice(from, from + BATCH);
        let replies: Ticket[];
        try {
          replies = await expo(
            "send",
            part.map(({ push, token }) => ({
              to: token,
              title: push.title,
              body: push.body,
              data: push.data,
              badge: push.badge,
              sound: "default",
              priority: "high",
              channelId: "default",
            })),
          );
          if (!Array.isArray(replies)) throw new Error("Expo sent no tickets");
        } catch (cause) {
          // Nothing in this part was accepted: the claim runs out and the pushes are tried again.
          console.error(String(cause));
          for (const { push } of part) retry.add(push.id);
          failed += part.length;
          continue;
        }
        part.forEach(({ push, token }, i) => {
          const ticket = replies[i];
          if (ticket?.status === "ok" && ticket.id) {
            tickets.push({ id: ticket.id, token });
            sent += 1;
            return;
          }
          failed += 1;
          const reason = ticket?.details?.error;
          if (reason === "DeviceNotRegistered") dead.push(token);
          // With one phone a retry is safe. With several it would repeat on the ones that worked.
          else if (reason === "MessageRateExceeded" && push.tokens.length === 1)
            retry.add(push.id);
          else console.error(`push refused: ${reason ?? "unknown"}`);
        });
      }
      await rpc("finish_push_v1", {
        done: pushes.map((push) => push.id).filter((id) => !retry.has(id)),
        tickets,
        dead,
      });
      if (retry.size) break;
    }

    const pending: Pending[] = await rpc("claim_push_receipts_v1");
    if (pending.length) {
      const receipts: Record<string, Ticket> = await expo("getReceipts", {
        ids: pending.map(({ id }) => id),
      });
      const checked = pending.filter(({ id }) => receipts[id]);
      for (const { id } of checked) {
        const reason = receipts[id].details?.error;
        if (reason && reason !== "DeviceNotRegistered")
          console.error(`push not delivered: ${reason}`);
      }
      await rpc("finish_push_receipts_v1", {
        checked: checked.map(({ id }) => id),
        dead: checked
          .filter(
            ({ id }) => receipts[id].details?.error === "DeviceNotRegistered",
          )
          .map(({ token }) => token),
      });
    }
  } catch (cause) {
    console.error(String(cause));
    return Response.json(
      { sent, failed, error: "incomplete" },
      { status: 502 },
    );
  }
  return Response.json({ sent, failed });
}
