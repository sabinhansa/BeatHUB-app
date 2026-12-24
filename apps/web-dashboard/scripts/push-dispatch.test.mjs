// Expo and the database are stubbed: this checks what the function sends, keeps and forgets.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dispatch } from "../supabase/functions/push-dispatch/handler.ts";

const env = {
  PUSH_DISPATCH_SECRET: "s3cret",
  SUPABASE_URL: "https://project.test",
  SUPABASE_SERVICE_ROLE_KEY: "service",
};
const call = (headers = { "x-push-secret": "s3cret" }) =>
  new Request("https://project.test/functions/v1/push-dispatch", {
    method: "POST",
    headers,
  });
const push = (id, ...tokens) => ({
  id,
  title: "Ada",
  body: "hi",
  data: { type: "message" },
  badge: 2,
  tokens,
});

function stub({ batches = [], receipts = [], expo = {} }) {
  const calls = [];
  const send = async (url, init) => {
    const name = url.split("/").at(-1);
    const body = JSON.parse(init.body);
    calls.push({ name, body, headers: init.headers });
    if (name === "claim_push_v1") return Response.json(batches.shift() ?? []);
    if (name === "claim_push_receipts_v1") return Response.json(receipts);
    if (name.startsWith("finish_")) return new Response(null, { status: 204 });
    return expo[name](body);
  };
  const sent = (name) =>
    calls.filter((entry) => entry.name === name).map(({ body }) => body);
  return { calls, send, sent };
}
const tickets = (...list) => Response.json({ data: list });
const dead = { status: "error", details: { error: "DeviceNotRegistered" } };

test("refuses callers without the secret and an unfinished setup", async () => {
  const { send, calls } = stub({});
  for (const headers of [{}, { "x-push-secret": "guess" }])
    assert.equal((await dispatch(call(headers), env, send)).status, 403);
  assert.equal((await dispatch(call(), {}, send)).status, 503);
  assert.equal(
    (await dispatch(new Request("https://project.test"), env, send)).status,
    405,
  );
  assert.equal(calls.length, 0);
});

test("sends one message per phone and forgets removed apps", async () => {
  const { send, sent, calls } = stub({
    batches: [[push(1, "a", "b"), push(2, "c")]],
    expo: {
      send: () =>
        tickets({ status: "ok", id: "t1" }, dead, { status: "ok", id: "t3" }),
    },
  });
  const reply = await dispatch(call(), env, send);
  assert.deepEqual(await reply.json(), { sent: 2, failed: 1 });
  assert.deepEqual(
    sent("send")[0].map(({ to, title, badge }) => [to, title, badge]),
    [
      ["a", "Ada", 2],
      ["b", "Ada", 2],
      ["c", "Ada", 2],
    ],
  );
  assert.deepEqual(sent("finish_push_v1"), [
    {
      done: [1, 2],
      tickets: [
        { id: "t1", token: "a" },
        { id: "t3", token: "c" },
      ],
      dead: ["b"],
    },
  ]);
  assert.ok(
    !calls.some(({ name, headers }) => name === "send" && "apikey" in headers),
    "Expo never sees the database key",
  );
});

test("keeps pushes when Expo is down, and splits large batches", async () => {
  const many = Array.from({ length: 101 }, (_, i) => push(i + 1, `t${i}`));
  let request = 0;
  const { send, sent } = stub({
    batches: [many],
    expo: {
      send: (body) =>
        request++
          ? new Response("down", { status: 503 })
          : tickets(...body.map(({ to }) => ({ status: "ok", id: to }))),
    },
  });
  await dispatch(call(), env, send);
  assert.deepEqual(
    sent("send").map((body) => body.length),
    [100, 1],
  );
  const [{ done }] = sent("finish_push_v1");
  assert.equal(done.length, 100);
  assert.ok(!done.includes(101));
});

test("reads receipts and drops phones Apple no longer knows", async () => {
  const { send, sent } = stub({
    receipts: [
      { id: "r1", token: "a" },
      { id: "r2", token: "b" },
      { id: "r3", token: "c" },
    ],
    expo: {
      getReceipts: () =>
        Response.json({ data: { r1: { status: "ok" }, r2: dead } }),
    },
  });
  await dispatch(call(), env, send);
  assert.deepEqual(sent("finish_push_receipts_v1"), [
    { checked: ["r1", "r2"], dead: ["b"] },
  ]);
});
