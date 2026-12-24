// A small Stripe stand-in and a local copy of the payments function, for tests on this machine.
// The stand-in keeps state and enforces the Stripe rules our money handling relies on: one result
// per idempotency key, refunds within the charge, transfers in the settled currency and within the
// charge. It cannot prove that Stripe itself accepts a request.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import Stripe from "stripe";
import { handle } from "../supabase/functions/payments/handler.ts";

const id = (prefix) => `${prefix}_${randomBytes(9).toString("hex")}`;

/** "a[b][0]=1" becomes { a: { b: { 0: "1" } } }. */
function parseForm(text) {
  const root = {};
  for (const [name, value] of new URLSearchParams(text)) {
    const path = name.split(/[[\]]+/).filter(Boolean);
    let node = root;
    for (const part of path.slice(0, -1)) node = node[part] ??= {};
    node[path.at(-1)] = value;
  }
  return root;
}

const body = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
};
const listen = (server) =>
  new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve(`http://127.0.0.1:${server.address().port}`),
    ),
  );

export class StripeStub {
  sessions = new Map();
  charges = new Map();
  refunds = [];
  transfers = [];
  accounts = new Map();
  requests = [];
  /** How many units of `settles` one US cent becomes. */
  settles = { currency: "usd", rate: 1 };
  #answers = new Map();
  #faults = [];
  #server = createServer((request, response) => this.#serve(request, response));

  async start() {
    this.url = await listen(this.#server);
    return this;
  }
  stop() {
    this.#server.close();
    this.#server.closeAllConnections();
  }

  /** The next matching request fails: before Stripe acts, or after it did and the answer is lost. */
  failNext(route, when = "before") {
    this.#faults.push({ route, when });
  }

  pay(sessionId, taxCents = 0) {
    const session = this.sessions.get(sessionId);
    if (session.status !== "open") throw new Error("This checkout is closed");
    const amount = session.amount_subtotal + taxCents;
    const charge = {
      id: id("ch"),
      object: "charge",
      amount,
      currency: "usd",
      transfer_group: session.transfer_group,
      balance_transaction: {
        id: id("txn"),
        amount: Math.round(amount * this.settles.rate),
        currency: this.settles.currency,
      },
    };
    const intent = {
      id: id("pi"),
      object: "payment_intent",
      latest_charge: charge.id,
    };
    charge.payment_intent = intent.id;
    this.charges.set(charge.id, charge);
    Object.assign(session, {
      status: "complete",
      payment_status: "paid",
      amount_total: amount,
      payment_intent: intent,
    });
    return { session, charge, intent: intent.id };
  }

  async #serve(request, response) {
    const url = new URL(request.url, "http://stub");
    const route = `${request.method} ${url.pathname}`;
    const text = (await body(request)).toString();
    const input = url.pathname.startsWith("/v2")
      ? JSON.parse(text || "{}")
      : parseForm(text || url.search.slice(1));
    const send = (status, value) => {
      response.writeHead(status, {
        "content-type": "application/json",
        "stripe-should-retry": "false",
      });
      response.end(JSON.stringify(value));
    };
    this.requests.push({ route, input });
    const fault = this.#faults.findIndex((entry) => route.match(entry.route));
    const [{ when } = {}] = fault < 0 ? [] : this.#faults.splice(fault, 1);
    const failure = { error: { type: "api_error", message: "stub outage" } };
    if (when === "before") return send(500, failure);

    const key = request.headers["idempotency-key"];
    const known =
      request.method === "POST" && key && this.#answers.get(`${route} ${key}`);
    if (known) {
      if (known.text !== text)
        return send(400, {
          error: {
            type: "idempotency_error",
            message: "Same key, different request",
          },
        });
      return send(known.status, known.value);
    }
    let status = 200;
    let value;
    try {
      value = this.#act(request.method, url, input);
    } catch (cause) {
      status = 400;
      value = {
        error: { type: "invalid_request_error", message: cause.message },
      };
    }
    if (request.method === "POST" && key && status === 200)
      this.#answers.set(`${route} ${key}`, { text, status, value });
    if (when === "after") return send(500, failure);
    send(status, value);
  }

  #act(method, url, input) {
    const [, version, ...parts] = url.pathname.split("/");
    const need = (value, message) => {
      if (!value) throw new Error(message);
      return value;
    };
    const list = (data) => ({ object: "list", data, has_more: false });
    const [kind, key, action] = version === "v2" ? parts.slice(1) : parts;

    if (kind === "checkout") {
      if (!action && method === "POST") {
        const session = {
          id: id("cs_test"),
          object: "checkout.session",
          status: "open",
          payment_status: "unpaid",
          currency: "usd",
          payment_intent: null,
          metadata: input.metadata,
          transfer_group: input.payment_intent_data.transfer_group,
          amount_subtotal: Object.values(input.line_items).reduce(
            (sum, line) =>
              sum + Number(line.price_data.unit_amount) * Number(line.quantity),
            0,
          ),
          expires_at: Number(input.expires_at),
          success_url: input.success_url,
          cancel_url: input.cancel_url,
        };
        need(session.amount_subtotal >= 50, "The amount is too small");
        need(
          session.expires_at - Date.now() / 1000 >= 1800,
          "expires_at must be at least 30 minutes from now",
        );
        session.url = `https://checkout.stripe.test/${session.id}`;
        this.sessions.set(session.id, session);
        return session;
      }
      const session = need(this.sessions.get(action), "No such session");
      if (parts[3] === "expire") {
        need(session.status === "open", "Only open sessions can be expired");
        session.status = "expired";
      }
      return session;
    }
    if (kind === "charges")
      return need(this.charges.get(key), "No such charge");
    if (kind === "refunds") {
      const mine = this.refunds.filter(
        (refund) => refund.payment_intent === input.payment_intent,
      );
      if (method === "GET") return list(mine);
      const charge = need(
        [...this.charges.values()].find(
          (entry) => entry.payment_intent === input.payment_intent,
        ),
        "No such payment",
      );
      const amount = Number(input.amount);
      const total = mine.reduce((sum, refund) => sum + refund.amount, amount);
      need(total <= charge.amount, "Refund is greater than the charge");
      const refund = {
        id: id("re"),
        object: "refund",
        status: "succeeded",
        amount,
        payment_intent: input.payment_intent,
        metadata: input.metadata,
      };
      this.refunds.push(refund);
      return refund;
    }
    if (kind === "transfers") {
      if (method === "GET" && !key)
        return list(
          this.transfers.filter(
            (transfer) => transfer.transfer_group === input.transfer_group,
          ),
        );
      if (key) {
        const transfer = need(
          this.transfers.find((entry) => entry.id === key),
          "No such transfer",
        );
        if (action !== "reversals") return transfer;
        need(!transfer.reversals.data.length, "Already reversed");
        const reversal = { id: id("trr"), amount: transfer.amount };
        transfer.reversals.data.push(reversal);
        return reversal;
      }
      const charge = need(
        this.charges.get(input.source_transaction),
        "No such charge",
      );
      const settled = charge.balance_transaction;
      need(
        input.currency === settled.currency,
        "The currency must match the balance transaction",
      );
      need(
        this.accounts.get(input.destination)?.ready,
        "The account cannot receive transfers",
      );
      const amount = Number(input.amount);
      const total = this.transfers
        .filter((entry) => entry.source_transaction === charge.id)
        .reduce((sum, entry) => sum + entry.amount, amount);
      need(total <= settled.amount, "Transfers are greater than the charge");
      const transfer = {
        id: id("tr"),
        object: "transfer",
        amount,
        currency: input.currency,
        destination: input.destination,
        source_transaction: charge.id,
        transfer_group: charge.transfer_group,
        metadata: input.metadata,
        reversals: list([]),
      };
      this.transfers.push(transfer);
      return transfer;
    }
    if (kind === "accounts") {
      if (method === "POST") {
        const account = { id: id("acct"), ready: false, input };
        this.accounts.set(account.id, account);
        return { id: account.id, object: "v2.core.account" };
      }
      const account = need(this.accounts.get(key), "No such account");
      return {
        id: account.id,
        object: "v2.core.account",
        configuration: {
          recipient: {
            capabilities: {
              stripe_balance: {
                stripe_transfers: {
                  status: account.ready ? "active" : "pending",
                },
              },
            },
          },
        },
      };
    }
    if (kind === "account_links")
      return {
        object: "v2.core.account_link",
        url: `https://connect.stripe.test/${input.use_case.type}`,
      };
    throw new Error(`The stub has no ${method} ${url.pathname}`);
  }
}

const webhookSecret = `whsec_${randomBytes(12).toString("hex")}`;
const runSecret = randomBytes(12).toString("hex");

/** Serves the payments function the way the Edge runtime would. */
export async function servePayments({
  supabaseUrl,
  secretKey,
  stub,
  env: overrides = {},
}) {
  const env = {
    SUPABASE_URL: supabaseUrl,
    SUPABASE_SERVICE_ROLE_KEY: secretKey,
    STRIPE_SECRET_KEY: "sk_test_local",
    STRIPE_WEBHOOK_SECRETS: `whsec_other,${webhookSecret}`,
    PAYMENTS_RUN_SECRET: runSecret,
    APP_RETURN_URLS: "beathub://,https://app.test/",
    STRIPE_API_BASE: stub.url,
    ...overrides,
  };
  const call = (path, init = {}) =>
    handle(new Request(`http://payments.test/payments/${path}`, init), env);
  const post = async (path, payload, headers = {}) => {
    const response = await call(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    });
    return { status: response.status, body: await response.json() };
  };
  return {
    call,
    post,
    run: () => post("run", {}, { "x-run-secret": runSecret }),
    event: async (event, secret = webhookSecret) => {
      const payload = JSON.stringify({ id: id("evt"), ...event });
      return post("webhook", payload, {
        "stripe-signature": await Stripe.webhooks.generateTestHeaderStringAsync(
          {
            payload,
            secret,
          },
        ),
      });
    },
  };
}
