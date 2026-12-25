// Uploading: one id per file, waiting out a running conversion, bounded retries, and posting once.
import type { LocalFile } from "@/src/media/files";
import { mimeOf, photoFile } from "@/src/media/files";
import type { TransportReply, TransportRequest } from "@/src/media/transport";
import { ClientError, createLiveSandboxRepository, LiveClient } from "@/src/repositories/liveSandboxRepository";
import { createUploader, MediaUploadError, needsAnotherFile, uploadMessage } from "@/src/repositories/mediaUploads";

const FILE: LocalFile = { uri: "file:///beat.wav", name: "Night drive.wav", mimeType: "audio/wav", bytes: 10 };
const ref = (path: string) => ({ path, url: null, contentType: "audio/mp4", bytes: 1, durationSec: 30 });
const reply = (status: number, body: unknown): TransportReply => ({ status, body: JSON.stringify(body) });
const DONE = reply(200, { files: { master: ref("a/full.wav"), preview: ref("a/preview.m4a") } });

function setup(answers: (TransportReply | "offline")[]) {
  const sent: TransportRequest[] = [];
  const waits: number[] = [];
  let tokens = 0;
  let clock = 0;
  const upload = createUploader({
    ingestUrl: "https://ingest.example.test/",
    send: async (request) => {
      sent.push(request);
      const answer = answers.shift();
      if (!answer || answer === "offline") throw new Error("no network");
      return answer;
    },
    accessToken: async () => `token${++tokens}`,
    wait: async (ms) => { waits.push(ms); clock += ms; },
    now: () => clock,
  });
  const run = () => upload({ id: "u1", kind: "master", file: FILE, options: { previewStartSec: 5, previewLengthSec: 30 } });
  return { run, sent, waits };
}
const codeOf = (run: Promise<unknown>) => run.then(() => "done", (cause) => (cause as MediaUploadError).code);

describe("uploader", () => {
  test("sends the file once with its kind, name, options and the session's token", async () => {
    const { run, sent } = setup([DONE]);
    expect((await run()).preview?.path).toBe("a/preview.m4a");
    const url = new URL(sent[0].url);
    expect(url.origin + url.pathname).toBe("https://ingest.example.test/media/u1");
    expect(Object.fromEntries(url.searchParams)).toEqual({ kind: "master", filename: "Night drive.wav", options: '{"previewStartSec":5,"previewLengthSec":30}' });
    expect(sent[0].headers).toEqual({ Authorization: "Bearer token1", "Content-Type": "audio/wav" });
  });

  test("a lost connection and a running conversion retry the same id, each with a current token", async () => {
    const running = reply(429, { code: "rate_limited", retry_after: 5 });
    const { run, sent, waits } = setup(["offline", running, running, DONE]);
    await run();
    expect(new Set(sent.map(({ url }) => url)).size).toBe(1);
    expect(sent.map(({ headers }) => headers.Authorization)).toEqual(["Bearer token1", "Bearer token2", "Bearer token3", "Bearer token4"]);
    expect(waits).toEqual([1000, 5000, 5000]);
  });

  test("gives up after three failed attempts, and never waits out a used-up budget", async () => {
    const offline = setup(["offline", "offline", "offline", DONE]);
    expect(await codeOf(offline.run())).toBe("offline");
    expect(offline.sent).toHaveLength(3);
    const budget = setup([reply(429, { code: "rate_limited", retry_after: 1800 }), DONE]);
    expect(await codeOf(budget.run())).toBe("rate_limited");
    const stuck = setup(Array.from({ length: 500 }, () => reply(429, { code: "rate_limited", retry_after: 5 })));
    expect(await codeOf(stuck.run())).toBe("unavailable");
  });

  test("a refused file stops at once with a sentence that says what to do", async () => {
    const { run, sent } = setup([reply(422, { code: "no_sound" }), DONE]);
    const cause = await run().catch((error) => error);
    expect(sent).toHaveLength(1);
    expect(needsAnotherFile(cause)).toBe(true);
    expect(uploadMessage(cause)).toMatch(/couldn't hear anything/);
    expect(await codeOf(setup([reply(403, { code: "revoked" })]).run())).toBe("forbidden");
    expect(await codeOf(setup([reply(200, { files: { preview: ref("x") } }), "offline", "offline"]).run())).toBe("offline"); // no master in the answer
  });
});

test("file types come from the extension first, because pickers disagree", () => {
  expect(mimeOf("a.WAV", "audio/vnd.wave")).toBe("audio/wav");
  expect(mimeOf("a.m4a", "audio/x-m4a")).toBe("audio/mp4");
  expect(mimeOf("kit.zip", "application/octet-stream")).toBe("application/zip");
  expect(mimeOf("a.flac", "audio/flac")).toBe("audio/flac");
  expect(photoFile("file:///x/IMG.png").mimeType).toBe("image/png");
  expect(photoFile("file:///x/IMG.jpg").mimeType).toBe("image/jpeg");
});

describe("posting through the live adapter", () => {
  const post = {
    id: "p1", kind: "demo", beatId: "b1", title: "Take", caption: null, createdAt: "2026-12-24T10:00:00Z",
    author: { id: "me", handle: "me", displayName: "Me", avatar: null },
    audio: { ...ref("me/take.m4a"), url: "/storage/v1/a?bh_exp=1" }, cover: null, counts: {}, viewer: {},
    video: { ...ref("me/v.mp4"), url: "/storage/v1/v", width: 720, height: 1280 }, poster: ref("me/p.jpg"),
  };
  function live(insertError: ClientError | null) {
    const inserted: [string, Record<string, unknown>][] = [];
    const client = {
      auth: { getSession: async () => ({ data: { session: { access_token: "t", user: { id: "me" } } }, error: null }) },
      rpc: async (fn: string, args: Record<string, unknown>) => { if (fn === "declare_rights_v1") inserted.push([fn, args]); return { data: post, error: null }; },
      from: (table: string) => ({ insert: async (row: Record<string, unknown>) => { inserted.push([table, row]); return { data: null, error: insertError }; } }),
    } as unknown as LiveClient;
    return { repository: createLiveSandboxRepository({ client, apiUrl: "https://api.example.test", ingestUrl: "https://ingest.example.test" }), inserted };
  }
  const input = { id: "p1", title: "Take", caption: null, beatId: "b1", audio: ref("me/take.m4a"), video: { video: ref("me/v.mp4"), poster: ref("me/p.jpg") }, rights: { samples: "none" as const, details: null } };

  test("declares the rights first, then inserts the paths under an id from the device and reads the post back", async () => {
    const { repository, inserted } = live(null);
    const created = await repository.media!.postDemo(input);
    expect(inserted[0]).toEqual(["declare_rights_v1", expect.objectContaining({ target_type: "post", target_id: "p1", samples: "none" })]);
    expect(inserted.slice(1)).toEqual([["demos", { id: "p1", title: "Take", caption: null, audio_path: "me/take.m4a", cover_path: null, video_path: "me/v.mp4", poster_path: "me/p.jpg", beat_id: "b1" }]]);
    expect(created.video).toMatchObject({ url: "https://api.example.test/storage/v1/v", width: 720, height: 1280 });
  });

  test("posting again after a lost answer succeeds, and a refusal does not", async () => {
    expect((await live({ code: "23505", message: "duplicate key" }).repository.media!.postDemo(input)).id).toBe("p1");
    await expect(live({ code: "42501", message: "denied" }).repository.media!.postDemo(input)).rejects.toMatchObject({ code: "forbidden" });
  });

  test("without an ingest service nothing is sent, and the person is told why", async () => {
    const { media } = createLiveSandboxRepository({ client: {} as LiveClient, apiUrl: "https://api.example.test" });
    const file = { uri: "file:///a.jpg", name: "a.jpg", mimeType: "image/jpeg", bytes: 1 };
    const refused = await media!.upload({ id: "u1", kind: "avatar", file, options: {} }).catch((cause: unknown) => cause);
    expect(refused).toMatchObject({ code: "not_ready" });
    expect(uploadMessage(refused)).toMatch(/isn't switched on/);
  });
});
