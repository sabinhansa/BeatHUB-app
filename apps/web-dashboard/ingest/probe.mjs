import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
const sampleRate = 48000;
const formats = {
  "audio/wav": {
    demuxer: "wav",
    codecs: ["pcm_s16le", "pcm_s24le", "pcm_s32le", "pcm_u8", "pcm_f32le"],
  },
  "audio/mpeg": { demuxer: "mp3", codecs: ["mp3"] },
  "audio/mp4": { demuxer: "mov", codecs: ["aac"] },
  "image/jpeg": { demuxer: "jpeg_pipe", codecs: ["mjpeg"] },
  "image/png": { demuxer: "png_pipe", codecs: ["png"] },
};

export class Rejection extends Error {}
const invalid = () => {
  throw new Rejection("invalid_media");
};

function magic(body) {
  if (
    body.subarray(0, 4).equals(Buffer.from("RIFF")) &&
    body.toString("ascii", 8, 12) === "WAVE"
  )
    return "audio/wav";
  if (body.toString("ascii", 4, 8) === "ftyp") return "audio/mp4";
  if (body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff)
    return "image/jpeg";
  if (
    body.toString("ascii", 0, 3) === "ID3" ||
    (body[0] === 0xff && (body[1] & 0xe0) === 0xe0)
  )
    return "audio/mpeg";
  if (body.subarray(0, 8).equals(pngSignature)) return "image/png";
  return null;
}

function checkWav(body) {
  if (body.length < 44 || body.readUInt32LE(4) !== body.length - 8) invalid();
  let offset = 12;
  let block;
  let data;
  while (offset + 8 <= body.length) {
    const name = body.toString("ascii", offset, offset + 4);
    const length = body.readUInt32LE(offset + 4);
    const next = offset + 8 + length + (length % 2);
    if (next > body.length) invalid();
    if (name === "fmt ") {
      if (block !== undefined || length < 16) invalid();
      block = body.readUInt16LE(offset + 20);
    }
    if (name === "data") {
      if (data !== undefined) invalid();
      data = length;
    }
    offset = next;
  }
  if (offset !== body.length || !block || !data || data % block) invalid();
}

function checkMp3(body) {
  // FFmpeg can silently discard a short final MPEG frame. Check frame
  // boundaries and accept the common leading ID3v2/trailing ID3v1 tags.
  let offset = 0;
  if (body.toString("ascii", 0, 3) === "ID3") {
    if (
      body.length < 10 ||
      body[3] < 2 ||
      body[3] > 4 ||
      body.subarray(6, 10).some((byte) => byte >= 128)
    )
      invalid();
    offset = 10 + (body[3] === 4 && body[5] & 0x10 ? 10 : 0);
    offset += body.subarray(6, 10).reduce((size, byte) => size * 128 + byte, 0);
  }
  const end =
    body.length > 128 &&
    body.toString("ascii", body.length - 128, body.length - 125) === "TAG"
      ? body.length - 128
      : body.length;
  const mpeg1 = [
    0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
  ];
  const mpeg2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  const start = offset;
  while (offset + 4 <= end) {
    const flags = body[offset + 1];
    const version = (flags >> 3) & 3;
    const coding = body[offset + 2];
    const bitrate = (version === 3 ? mpeg1 : mpeg2)[coding >> 4];
    const rate =
      [44100, 48000, 32000][(coding >> 2) & 3] /
      (version === 3 ? 1 : version === 2 ? 2 : 4);
    if (
      body[offset] !== 0xff ||
      (flags & 0xe0) !== 0xe0 ||
      version === 1 ||
      ((flags >> 1) & 3) !== 1 ||
      !bitrate ||
      !rate
    )
      invalid();
    offset +=
      Math.floor(((version === 3 ? 144000 : 72000) * bitrate) / rate) +
      ((coding >> 1) & 1);
  }
  if (offset !== end || offset === start) invalid();
}

function checkM4a(body) {
  let offset = 0;
  const boxes = new Set();
  while (offset + 8 <= body.length) {
    const size = body.readUInt32BE(offset);
    const length =
      size === 1 && offset + 16 <= body.length
        ? Number(body.readBigUInt64BE(offset + 8))
        : size;
    if (length < (size === 1 ? 16 : 8) || length > body.length - offset)
      invalid();
    boxes.add(body.toString("ascii", offset + 4, offset + 8));
    offset += length;
  }
  if (offset !== body.length || !boxes.has("moov") || !boxes.has("mdat"))
    invalid();
}

function checkPng(body, maxEdge) {
  if (
    body.length < 33 ||
    body.readUInt32BE(8) !== 13 ||
    body.toString("ascii", 12, 16) !== "IHDR"
  )
    invalid();
  for (const dimension of [body.readUInt32BE(16), body.readUInt32BE(20)])
    if (!dimension || dimension > maxEdge) invalid();
  let offset = 8;
  while (offset + 12 <= body.length) {
    const length = body.readUInt32BE(offset);
    const type = body.toString("ascii", offset + 4, offset + 8);
    offset += 12 + length;
    if (type === "acTL") invalid();
    if (type === "IEND" && length === 0 && offset === body.length) return;
  }
  invalid();
}

export async function probe(
  body,
  mime,
  { max_seconds: maxSeconds, max_edge: maxEdge },
) {
  const detected = magic(body);
  if (detected !== mime)
    throw new Rejection(detected ? "invalid_media" : "unsupported_media");
  if (mime === "audio/wav") checkWav(body);
  if (mime === "audio/mpeg") checkMp3(body);
  if (mime === "audio/mp4") checkM4a(body);
  if (mime === "image/png") checkPng(body, maxEdge);
  if (mime === "image/jpeg" && body.readUInt16BE(body.length - 2) !== 0xffd9)
    invalid();

  const directory = await mkdtemp(join(tmpdir(), "beathub-"));
  try {
    const path = join(directory, "payload");
    await writeFile(path, body);
    const { demuxer, codecs } = formats[mime];
    const input = [
      "-v",
      "error",
      "-max_alloc",
      "67108864",
      "-protocol_whitelist",
      "file,pipe",
      "-f",
      demuxer,
      ...(demuxer === "mov" ? ["-enable_drefs", "0"] : []),
      "-i",
      path,
    ];
    const options = {
      timeout: 15000,
      killSignal: "SIGKILL",
      env: { PATH: process.env.PATH },
    };
    const { stdout } = await exec(
      "ffprobe",
      [
        ...input,
        "-show_entries",
        "stream=codec_name,codec_type,width,height",
        "-of",
        "json",
      ],
      { ...options, maxBuffer: 65536 },
    );
    const { streams } = JSON.parse(stdout);
    const [stream] = streams;
    const cover = mime.startsWith("image/");
    if (
      streams.length !== 1 ||
      stream.codec_type !== (cover ? "video" : "audio")
    )
      invalid();
    const codec = stream.codec_name;
    if (!codecs.includes(codec)) throw new Rejection("unsupported_media");
    const { width, height } = stream;
    if (
      cover &&
      (!(width > 0 && height > 0) || Math.max(width, height) > maxEdge)
    )
      invalid();

    const { stdout: decoded, stderr } = await exec(
      "ffmpeg",
      [
        "-nostdin",
        "-xerror",
        "-err_detect",
        "explode+crccheck",
        "-threads",
        "1",
        ...input,
        "-map",
        "0:0",
        ...(cover
          ? ["-frames:v", "2", "-f", "framecrc", "pipe:1"]
          : [
              "-af",
              "asetpts=N/SR/TB",
              "-t",
              String(maxSeconds + 1),
              "-ac",
              "1",
              "-ar",
              String(sampleRate),
              "-f",
              "s16le",
              "pipe:1",
            ]),
      ],
      {
        ...options,
        encoding: "buffer",
        maxBuffer: cover ? 65536 : (maxSeconds + 1) * sampleRate * 2 + 65536,
      },
    );
    if (stderr.length || !decoded.length) invalid();
    if (cover) {
      if (decoded.toString().match(/^0,/gm)?.length !== 1) invalid();
      return { codec, width, height };
    }
    const durationSec = decoded.length / (sampleRate * 2);
    if (durationSec > maxSeconds) throw new Rejection("too_long");
    return { codec, durationSec };
  } catch (error) {
    if (error instanceof Rejection) throw error;
    if (
      typeof error.code === "number" ||
      error.killed ||
      error.signal ||
      error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
    )
      invalid();
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
