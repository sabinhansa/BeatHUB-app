// Payments: opens Stripe Checkout, listens to Stripe, delivers files and pays sellers. Prices and
// permissions live in the database (docs/payments.md). This function only carries messages between
// the app, the database and Stripe, and holds the keys the app must never see.
import Stripe from "stripe";
import { type LicenceDocument, renderLicence } from "./licence.ts";

export interface Env {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  STRIPE_SECRET_KEY?: string;
  /** Signing secrets, separated by commas: one per webhook endpoint. */
  STRIPE_WEBHOOK_SECRETS?: string;
  /** Lets the scheduler call `run`. */
  PAYMENTS_RUN_SECRET?: string;
  /** Has to be "yes" before a live Stripe key is accepted. */
  PAYMENTS_LIVE?: string;
  /** "on" adds VAT and sales tax with Stripe Tax. */
  STRIPE_TAX?: string;
  /** Where Stripe may send people back to, separated by commas. */
  APP_RETURN_URLS?: string;
  /** Public address of this function when it is not `<SUPABASE_URL>/functions/v1/payments`. */
  PAYMENTS_PUBLIC_URL?: string;
  /** Tests only: a Stripe stand-in on this machine. */
  STRIPE_API_BASE?: string;
}

// Stripe and database rows arrive untyped here; each handler reads only the fields it checks.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail?: string;
  constructor(status: number, code: string, detail?: string) {
    super(code);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers":
    "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });

/** Stripe's tax categories: downloaded audio, and general services. */
const TAX_CODE = { file: "txcd_10401100", service: "txcd_20030000" };

function connectStripe(env: Env): Stripe {
  const key = env.STRIPE_SECRET_KEY;
  if (!key) throw new Refusal(503, "not_configured");
  if (!/^(sk|rk)_test_/.test(key) && env.PAYMENTS_LIVE !== "yes")
    throw new Refusal(503, "live_key_refused");
  const base = env.STRIPE_API_BASE ? new URL(env.STRIPE_API_BASE) : null;
  if (base && !["127.0.0.1", "localhost"].includes(base.hostname))
    throw new Refusal(503, "not_configured");
  return new Stripe(key, {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 2,
    ...(base && {
      protocol: "http" as const,
      host: base.hostname,
      port: base.port,
    }),
  });
}

const isTest = (env: Env) => env.STRIPE_SECRET_KEY?.includes("_test_") ?? true;

/** Calls one database function, as the signed-in person or with the secret key. */
async function rpc(env: Env, name: string, args: Json, user?: Json) {
  const secret = env.SUPABASE_SERVICE_ROLE_KEY!;
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(user ?? {
        apikey: secret,
        // The newer sb_secret_ keys are not tokens and go in `apikey` alone.
        ...(secret.startsWith("sb_")
          ? {}
          : { authorization: `Bearer ${secret}` }),
      }),
    },
    body: JSON.stringify(args),
  });
  const text = await response.text();
  if (response.ok) return text ? JSON.parse(text) : null;
  let failure: Json = {};
  try {
    failure = JSON.parse(text);
  } catch {
    // A gateway page, not PostgREST.
  }
  if (!user) throw new Error(`${name}: ${failure.message ?? response.status}`);
  if (failure.code === "22023")
    throw new Refusal(409, failure.message, failure.details ?? undefined);
  if (failure.code === "P0002") throw new Refusal(404, "not_found");
  if (failure.code === "42501")
    throw new Refusal(403, failure.message ?? "forbidden");
  if (response.status === 401) throw new Refusal(401, "forbidden");
  throw new Error(`${name}: ${failure.message ?? response.status}`);
}

async function person(request: Request, env: Env) {
  const authorization = request.headers.get("authorization");
  const apikey = request.headers.get("apikey");
  if (!authorization || !apikey) throw new Refusal(401, "forbidden");
  const headers = { authorization, apikey };
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers });
  if (response.status >= 500) throw new Error("auth is unavailable");
  if (!response.ok) throw new Refusal(401, "forbidden");
  const { id, email } = await response.json();
  return {
    id: id as string,
    email: (email || undefined) as string | undefined,
    headers,
  };
}
type Person = Awaited<ReturnType<typeof person>>;

const returnBases = (env: Env) =>
  (env.APP_RETURN_URLS || "beathub://")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean);

/** Stripe only returns to https, so people pass through `back` on their way to the app. */
function backUrl(env: Env, to: unknown, path: string, result: string) {
  const bases = returnBases(env);
  const base = to === undefined ? bases[0] : to;
  if (typeof base !== "string" || !bases.includes(base))
    throw new Refusal(400, "invalid_return");
  const self =
    env.PAYMENTS_PUBLIC_URL ?? `${env.SUPABASE_URL}/functions/v1/payments`;
  return `${self}/back?${new URLSearchParams({ to: base, path, result })}`;
}

function goBack(url: URL, env: Env) {
  const to = url.searchParams.get("to") ?? "";
  const path = url.searchParams.get("path") ?? "";
  const result = url.searchParams.get("result") ?? "";
  if (
    !returnBases(env).includes(to) ||
    !/^(artist\/shop\/order\/[0-9a-f-]{36}|payouts)$/.test(path) ||
    !/^[a-z]{1,20}$/.test(result)
  )
    return reply(400, { code: "invalid_return" });
  return new Response(null, {
    status: 303,
    headers: { location: `${to}${path}?result=${result}` },
  });
}

async function checkout(body: Json, who: Person, env: Env) {
  const stripe = connectStripe(env);
  const back = (order: string, result: string) =>
    backUrl(env, body.returnTo, `artist/shop/order/${order}`, result);
  back("", "check"); // Refuses a bad address before anything is reserved.
  const order = await rpc(
    env,
    "create_order_v1",
    {
      items: body.items ?? null,
      client_key: body.clientKey ?? null,
      licensee: body.licensee ?? null,
      platform: body.platform ?? null,
      expected_cents: body.expectedCents ?? null,
    },
    who.headers,
  );
  for (const session of order.superseded)
    await stripe.checkout.sessions.expire(session).catch(() => undefined);
  if (order.status === "paid") return { orderId: order.id, url: null };
  if (order.status !== "pending") throw new Refusal(409, "checkout_expired");

  const tax = env.STRIPE_TAX === "on";
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      client_reference_id: order.id,
      customer_email: who.email,
      line_items: order.items
        .filter((item: Json) => item.paidCents > 0)
        .map((item: Json) => ({
          quantity: 1,
          price_data: {
            currency: order.currency,
            unit_amount: item.paidCents,
            ...(tax && { tax_behavior: "exclusive" }),
            product_data: {
              name: item.listingTitle,
              description: `${item.optionName}, by ${item.seller.displayName}`,
              ...(tax && {
                tax_code:
                  item.listingType === "service"
                    ? TAX_CODE.service
                    : TAX_CODE.file,
              }),
            },
          },
        })),
      ...(tax && {
        automatic_tax: { enabled: true, liability: { type: "self" } },
      }),
      metadata: { order_id: order.id },
      payment_intent_data: {
        transfer_group: order.id,
        metadata: { order_id: order.id },
      },
      // Stripe's minimum is 30 minutes. The reservation outlasts the checkout page.
      expires_at: Math.floor(Date.parse(order.createdAt) / 1000) + 35 * 60,
      success_url: back(order.id, "paid"),
      cancel_url: back(order.id, "canceled"),
    },
    { idempotencyKey: `checkout_${order.id}` },
  );
  const opened = await rpc(env, "commerce_open_checkout_v1", {
    order_id: order.id,
    session_id: session.id,
  });
  if (!opened) {
    await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
    throw new Refusal(409, "checkout_expired");
  }
  return { orderId: order.id, url: session.url };
}

/** Completes the order if Stripe has the money. Safe to repeat. */
async function settle(stripe: Stripe, sessionId: string, env: Env) {
  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ["payment_intent"],
  });
  const intent = session.payment_intent as Stripe.PaymentIntent | null;
  if (
    session.payment_status !== "paid" ||
    !session.metadata?.order_id ||
    !intent
  )
    return session;
  await rpc(env, "commerce_mark_paid_v1", {
    order_id: session.metadata.order_id,
    session_id: session.id,
    payment_intent: intent.id,
    charge:
      typeof intent.latest_charge === "string"
        ? intent.latest_charge
        : intent.latest_charge?.id,
    goods_cents: session.amount_subtotal,
    charged_cents: session.amount_total,
    currency: session.currency,
  });
  return session;
}

/** The app asks after the payment page closes, so nobody waits for a slow webhook. */
async function confirm(body: Json, who: Person, env: Env) {
  const load = () =>
    rpc(env, "get_order_v1", { order_id: body.orderId ?? null }, who.headers);
  let order = await load();
  if (order.status === "paid") return order;
  const sessionId = await rpc(env, "commerce_session_v1", {
    order_id: order.id,
  });
  const stripe = connectStripe(env);
  if (sessionId) {
    const session = await settle(stripe, sessionId, env);
    // `leave` means the person closed the page. An open page is closed for good, which frees an
    // exclusive. A payment that is still being processed is left alone.
    if (body.leave === true && session.status === "open") {
      const closed = await stripe.checkout.sessions.expire(sessionId).then(
        () => true,
        () => false,
      );
      if (closed)
        await rpc(env, "commerce_close_checkout_v1", { order_id: order.id });
      else await settle(stripe, sessionId, env);
    }
  } else if (body.leave === true && order.status === "pending")
    await rpc(env, "commerce_close_checkout_v1", { order_id: order.id });
  order = await load();
  return order;
}

async function licencePath(itemId: string, buyer: string, env: Env) {
  const licence = await rpc(env, "commerce_licence_v1", {
    item_id: itemId,
    buyer,
  });
  if (!licence) throw new Refusal(404, "not_found");
  if (licence.path) return licence;
  const pdf = await renderLicence(
    licence.document as LicenceDocument,
    isTest(env),
  );
  const digest = await crypto.subtle.digest("SHA-256", pdf as BufferSource);
  const sha256 = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const path = `${licence.id}/${sha256.slice(0, 16)}.pdf`;
  await storage(env, `object/licence-documents/${path}`, pdf, {
    "content-type": "application/pdf",
    "x-upsert": "true",
  });
  // The first stored file wins, so two requests at once still end with one licence.
  licence.path = await rpc(env, "commerce_save_licence_v1", {
    licence_id: licence.id,
    path,
    sha256,
  });
  return licence;
}

async function storage(
  env: Env,
  path: string,
  body: BodyInit | Uint8Array,
  headers: Json,
) {
  const secret = env.SUPABASE_SERVICE_ROLE_KEY!;
  const response = await fetch(`${env.SUPABASE_URL}/storage/v1/${path}`, {
    method: "POST",
    headers: { apikey: secret, authorization: `Bearer ${secret}`, ...headers },
    body: body as BodyInit,
  });
  if (!response.ok)
    throw new Error(`storage ${response.status}: ${await response.text()}`);
  return response.json();
}

/** A link that works for one minute. */
async function download(body: Json, who: Person, env: Env) {
  let file: { bucket: string; path: string; name: string };
  if (body.licence === true) {
    // Also confirms that the session is still allowed in.
    await rpc(env, "list_purchases_v1", { page_limit: 1 }, who.headers);
    const licence = await licencePath(String(body.itemId), who.id, env);
    file = {
      bucket: "licence-documents",
      path: licence.path,
      name: `BeatHUB license ${licence.number}.pdf`,
    };
  } else {
    file = await rpc(
      env,
      "purchase_file_v1",
      { item_id: body.itemId ?? null, file_id: body.fileId ?? null },
      who.headers,
    );
  }
  const path = file.path.split("/").map(encodeURIComponent).join("/");
  const { signedURL } = await storage(
    env,
    `object/sign/${file.bucket}/${path}`,
    JSON.stringify({ expiresIn: 60 }),
    { "content-type": "application/json" },
  );
  return {
    // Relative, like every other media address the server returns.
    path: `/storage/v1${signedURL}&${new URLSearchParams({ download: file.name })}`,
    name: file.name,
  };
}

const RECIPIENT = { include: ["configuration.recipient" as const] };

async function refreshSeller(stripe: Stripe, accountId: string, env: Env) {
  const account = await stripe.v2.core.accounts.retrieve(accountId, RECIPIENT);
  const ready =
    account.configuration?.recipient?.capabilities?.stripe_balance
      ?.stripe_transfers?.status === "active";
  await rpc(env, "commerce_seller_ready_v1", { account_id: accountId, ready });
  return ready;
}

/** Opens Stripe's own pages: identity and bank details first, the seller's dashboard after that. */
async function payoutSetup(body: Json, who: Person, env: Env) {
  const stripe = connectStripe(env);
  const back = (result: string) =>
    backUrl(env, body.returnTo, "payouts", result);
  back("check");
  await rpc(env, "payout_summary_v1", {}, who.headers);
  let accountId = await rpc(env, "commerce_seller_v1", { profile_id: who.id });
  if (!accountId) {
    if (!who.email) throw new Refusal(409, "email_required");
    const account = await stripe.v2.core.accounts.create(
      {
        contact_email: who.email,
        dashboard: "express",
        defaults: {
          responsibilities: {
            fees_collector: "application",
            losses_collector: "application",
          },
        },
        configuration: {
          recipient: {
            capabilities: {
              stripe_balance: { stripe_transfers: { requested: true } },
            },
          },
        },
        metadata: { profile_id: who.id },
      },
      { idempotencyKey: `seller_${who.id}` },
    );
    await rpc(env, "commerce_save_seller_v1", {
      profile_id: who.id,
      account_id: account.id,
    });
    accountId = await rpc(env, "commerce_seller_v1", { profile_id: who.id });
  }
  const ready = await refreshSeller(stripe, accountId, env);
  const link = await stripe.v2.core.accountLinks.create({
    account: accountId,
    use_case: ready
      ? {
          type: "account_dashboard",
          account_dashboard: { refresh_url: back("again") },
        }
      : {
          type: "account_onboarding",
          account_onboarding: {
            refresh_url: back("again"),
            return_url: back("done"),
            collection_options: { fields: "eventually_due" },
          },
        },
  });
  return { url: link.url };
}

async function payoutStatus(who: Person, env: Env) {
  await rpc(env, "payout_summary_v1", {}, who.headers);
  const accountId = await rpc(env, "commerce_seller_v1", {
    profile_id: who.id,
  });
  if (accountId) await refreshSeller(connectStripe(env), accountId, env);
  return rpc(env, "payout_summary_v1", {}, who.headers);
}

async function webhook(request: Request, env: Env) {
  const stripe = connectStripe(env);
  const secrets = (env.STRIPE_WEBHOOK_SECRETS ?? "").split(",").filter(Boolean);
  const signature = request.headers.get("stripe-signature");
  if (!secrets.length) throw new Refusal(503, "not_configured");
  const payload = await request.text();
  let genuine = false;
  for (const secret of secrets)
    genuine ||= await stripe.webhooks
      .signature!.verifyHeaderAsync(payload, signature ?? "", secret.trim())
      .catch(() => false);
  if (!genuine) throw new Refusal(400, "invalid_signature");

  const event = JSON.parse(payload);
  const object = event.data?.object;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      // Other products may share the Stripe account one day.
      if (object.metadata?.order_id) await settle(stripe, object.id, env);
      break;
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed":
      if (object.metadata?.order_id)
        await rpc(env, "commerce_close_checkout_v1", {
          order_id: object.metadata.order_id,
        });
      break;
    case "charge.dispute.created":
    case "charge.dispute.closed":
      await rpc(env, "commerce_dispute_v1", {
        payment_intent: object.payment_intent,
        dispute: object.id,
        outcome:
          event.type === "charge.dispute.created"
            ? "open"
            : object.status === "lost"
              ? "lost"
              : "won",
      });
      break;
    case "charge.refunded":
      if (object.refunded)
        await rpc(env, "commerce_refunded_elsewhere_v1", {
          payment_intent: object.payment_intent,
        });
      break;
    case "refund.failed":
      await rpc(env, "commerce_refund_failed_v1", {
        refund_id: object.id,
        error: object.failure_reason ?? "failed",
      });
      break;
    default:
      if (event.related_object?.type === "v2.core.account")
        await refreshSeller(stripe, event.related_object.id, env);
  }
  await rpc(env, "commerce_record_event_v1", {
    event_id: event.id,
    event_type: event.type,
  });
  return { received: true };
}

interface Job {
  kind: "refund" | "transfer" | "reversal" | "settle";
  itemId: string;
  orderId: string;
  attempts: number;
  paymentIntent?: string;
  amountCents?: number;
  charge?: string;
  chargedCents?: number;
  shareCents?: number;
  destination?: string;
  transferId?: string;
}
interface Done {
  stripe_id: string | null;
  amount?: number;
  currency?: string;
}

/**
 * Moves money once. If an earlier attempt's answer was lost, Stripe is asked for its result first,
 * because an idempotency key only protects a repeat for a limited time.
 */
async function work(stripe: Stripe, job: Job): Promise<Done> {
  const metadata = { item_id: job.itemId, order_id: job.orderId };
  const once = { idempotencyKey: `${job.kind}_${job.itemId}_${job.attempts}` };
  const mine = (entry: { metadata: Stripe.Metadata | null }) =>
    entry.metadata?.item_id === job.itemId;
  const again = job.attempts > 1;

  if (job.kind === "refund") {
    const payment_intent = job.paymentIntent!;
    const sent =
      again &&
      (await stripe.refunds.list({ payment_intent, limit: 100 })).data.find(
        (refund) =>
          mine(refund) &&
          refund.status !== "failed" &&
          refund.status !== "canceled",
      );
    const refund =
      sent ||
      (await stripe.refunds.create(
        { payment_intent, amount: job.amountCents, metadata },
        once,
      ));
    return { stripe_id: refund.id };
  }
  if (job.kind === "reversal") {
    const transfer = await stripe.transfers.retrieve(job.transferId!);
    const reversal =
      transfer.reversals?.data[0] ??
      (await stripe.transfers.createReversal(transfer.id, { metadata }, once));
    return { stripe_id: reversal.id };
  }
  const sent =
    (again || job.kind === "settle") &&
    (
      await stripe.transfers.list({ transfer_group: job.orderId, limit: 100 })
    ).data.find(mine);
  if (sent)
    return { stripe_id: sent.id, amount: sent.amount, currency: sent.currency };
  if (job.kind === "settle") return { stripe_id: null };

  const charge = await stripe.charges.retrieve(job.charge!, {
    expand: ["balance_transaction"],
  });
  const settled =
    charge.balance_transaction as Stripe.BalanceTransaction | null;
  if (!settled) throw new Error("The charge has not settled yet");
  // Stripe wants the transfer in the currency the charge settled in, which is not always dollars.
  const amount =
    settled.currency === charge.currency
      ? job.shareCents!
      : Math.floor((job.shareCents! * settled.amount) / charge.amount);
  const transfer = await stripe.transfers.create(
    {
      amount,
      currency: settled.currency,
      destination: job.destination!,
      source_transaction: charge.id,
      metadata,
    },
    once,
  );
  return { stripe_id: transfer.id, amount, currency: settled.currency };
}

async function run(request: Request, env: Env) {
  const secret = env.PAYMENTS_RUN_SECRET;
  if (!secret) throw new Refusal(503, "not_configured");
  const digest = async (text: string) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    ).join();
  const given = request.headers.get("x-run-secret") ?? "";
  if ((await digest(given)) !== (await digest(secret)))
    throw new Refusal(401, "forbidden");
  const stripe = connectStripe(env);
  const jobs: Job[] = await rpc(env, "commerce_claim_work_v1", {});
  let failed = 0;
  for (const job of jobs) {
    const result: Json = await work(stripe, job).catch((cause) => {
      failed += 1;
      return {
        stripe_id: null,
        error: String(cause?.message ?? cause) || "failed",
      };
    });
    if (result.error)
      console.error(`payments ${job.kind} ${job.itemId}: ${result.error}`);
    await rpc(env, "commerce_finish_work_v1", {
      kind: job.kind,
      item_id: job.itemId,
      ...result,
    });
  }
  return { done: jobs.length - failed, failed };
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const route = url.pathname.split("/").filter(Boolean).at(-1);
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: CORS });
  if (request.method === "GET" && route === "back") return goBack(url, env);
  if (request.method !== "POST")
    return reply(405, { code: "method_not_allowed" });
  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)
      throw new Refusal(503, "not_configured");
    if (route === "webhook") return reply(200, await webhook(request, env));
    if (route === "run") return reply(200, await run(request, env));

    const who = await person(request, env);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object")
      throw new Refusal(400, "invalid_request");
    switch (route) {
      case "checkout":
        return reply(200, await checkout(body, who, env));
      case "confirm":
        return reply(200, await confirm(body, who, env));
      case "download":
        return reply(200, await download(body, who, env));
      case "payout-setup":
        return reply(200, await payoutSetup(body, who, env));
      case "payout-status":
        return reply(200, await payoutStatus(who, env));
      default:
        return reply(404, { code: "not_found" });
    }
  } catch (cause) {
    if (cause instanceof Refusal)
      return reply(cause.status, { code: cause.code, detail: cause.detail });
    console.error(
      `payments ${route}: ${cause instanceof Error ? cause.message : "failed"}`,
    );
    return reply(502, { code: "unavailable" });
  }
}
