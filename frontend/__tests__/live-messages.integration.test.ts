/**
 * Opt-in: two accounts chatting through the live adapter and the inbox client against the disposable
 * local stack (project `beathub-m1-local`). Skipped unless BEATHUB_LIVE_INTEGRATION=1. Needs the
 * stack with open sign-up, Mailpit on 54624 and BEATHUB_LOCAL_PUBLISHABLE_KEY.
 */
import { createInboxClient, InboxClient } from "@/src/messaging/inboxClient";
import { createLiveSandboxRepository } from "@/src/repositories/liveSandboxRepository";
import { toRepoError, withRetry } from "@/src/repositories/sandboxRepository";
import { createMemorySessionStorage } from "@/src/services/secureSessionStorage";
import { createLiveClient } from "@/src/services/supabaseClient";
import { uuid } from "@/src/utils/uuid";

// The playground when its address is set, else the plain local stack.
const API = process.env.BEATHUB_PLAYGROUND_URL ?? "http://127.0.0.1:54621";
const MAILPIT = process.env.BEATHUB_PLAYGROUND_URL ? "http://127.0.0.1:54724" : "http://127.0.0.1:54624";
const KEY = process.env.BEATHUB_LOCAL_PUBLISHABLE_KEY ?? "";
const suffix = Date.now().toString(36);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until<Value>(check: () => Value | undefined | false | null | Promise<Value | undefined | false | null>, what: string): Promise<Value> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const value = await check();
    if (value) return value;
    await pause(150);
  }
  throw new Error(`timed out waiting for ${what}`);
}

const codeFor = (email: string) => until(async () => {
  const search = await (await fetch(`${MAILPIT}/api/v1/search?${new URLSearchParams({ query: `to:${email}` })}`)).json();
  const id = search.messages?.[0]?.ID as string | undefined;
  if (!id) return null;
  return /<strong[^>]*>(\d{6})<\/strong>/.exec((await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()).HTML)?.[1];
}, "a code");

async function account(name: string) {
  const email = `${name}.${suffix}@example.com`;
  const live = createLiveSandboxRepository({ client: createLiveClient({ url: API, publishableKey: KEY }, createMemorySessionStorage()), apiUrl: API });
  await live.auth.requestCode(email);
  await live.auth.verifyCode(email, await codeFor(email));
  const profile = await live.auth.createProfile({ handle: `${name}_${suffix}`, displayName: name, role: "artist", avatar: null });
  const inbox = createInboxClient({ messaging: live.messaging, profileId: profile.id, run: withRetry, newId: uuid, isMissing: (cause) => toRepoError(cause).code === "not_found" });
  inbox.start();
  return { live, inbox, profile };
}

(process.env.BEATHUB_LIVE_INTEGRATION === "1" ? describe : describe.skip)("a conversation against the local stack", () => {
  jest.setTimeout(60_000);
  const open: { live: { auth: { signOut(): Promise<void> } }; inbox: InboxClient }[] = [];
  afterAll(async () => {
    for (const { inbox, live } of open) { inbox.stop(); await live.auth.signOut(); }
  });

  it("delivers, reads, shows typing and hides a cleared chat for one side", async () => {
    const [nia, omar] = await Promise.all([account("nia"), account("omar")]);
    open.push(nia, omar);
    expect((await nia.live.messaging.listPeople(`omar_${suffix}`)).map((person) => person.id)).toEqual([omar.profile.id]);
    const room = await nia.inbox.startWith(omar.profile.id);
    const leave = nia.inbox.watch(room);
    await nia.inbox.send(room, "hello from a real account", null, null);

    const arrived = await until(() => omar.inbox.getState().chats[room], "the message");
    expect(arrived.record).toMatchObject({ unread: 1, peer: { id: nia.profile.id } });
    await until(() => nia.inbox.getState().chats[room].record.peerDeliveredSeq === 1, "delivery");
    omar.inbox.watch(room);
    omar.inbox.markRead(room);
    await until(() => nia.inbox.getState().chats[room].record.peerReadSeq === 1, "the read receipt");
    await until(() => { omar.inbox.sayTyping(room); return nia.inbox.getState().chats[room].typing; }, "typing");
    await omar.inbox.send(room, "and back", null, null);
    await until(() => nia.inbox.getState().chats[room].messages.at(-1)?.text === "and back", "the answer");
    expect(nia.inbox.getState().chats[room].typing).toBe(false);

    leave();
    await nia.inbox.clear(room);
    await nia.inbox.sync();
    expect(nia.inbox.getState().chats[room]).toBeUndefined();
    expect(omar.inbox.getState().chats[room].messages).toHaveLength(2);
  });
});
