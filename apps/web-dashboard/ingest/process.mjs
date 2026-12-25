// Turns one uploaded file into the files the app plays: a preview cut from a full beat, a take
// mixed over its beat, a streaming video with a poster and its sound, or a resized photo.
import { execFile } from "node:child_process";
import { open, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Rejection } from "./probe.mjs";

const exec = promisify(execFile);
const env = { PATH: process.env.PATH };
const maxPhotoPixels = 64_000_000;
const maxVideoEdge = 4096;

const demuxers = {
  "audio/wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp4": "mov",
  "audio/webm": "matroska",
  "video/mp4": "mov",
  "video/quicktime": "mov",
  "image/jpeg": "jpeg_pipe",
  "image/png": "png_pipe",
};
const audioCodecs = /^(pcm_(s16|s24|s32|f32|f64)le|pcm_u8|mp3|aac|alac|opus)$/;
const videoCodecs = /^(h264|hevc)$/;

const invalid = () => {
  throw new Rejection("invalid_media");
};

async function run(tool, args, timeout = 60_000) {
  try {
    const { stdout } = await exec(tool, args, {
      env,
      timeout,
      killSignal: "SIGKILL",
      maxBuffer: 1 << 20,
    });
    return stdout;
  } catch (error) {
    // The tool ran and refused the file. Anything else is a worker fault, which the client retries.
    if (typeof error.code === "number") invalid();
    throw error;
  }
}

function input(path, mime) {
  const demuxer = demuxers[mime];
  return [
    "-v",
    "error",
    "-protocol_whitelist",
    "file,pipe",
    "-f",
    demuxer,
    ...(demuxer === "mov" ? ["-enable_drefs", "0"] : []),
    "-i",
    path,
  ];
}

const ffmpeg = (args, timeout) =>
  run(
    "ffmpeg",
    ["-nostdin", "-y", "-max_alloc", "268435456", ...args],
    timeout,
  );

async function inspect(path, mime) {
  const { streams = [], format = {} } = JSON.parse(
    await run("ffprobe", [
      ...input(path, mime),
      "-show_entries",
      "stream=index,codec_name,codec_type,width,height,color_transfer:stream_disposition=attached_pic:stream_side_data=rotation:format=duration",
      "-of",
      "json",
    ]),
  );
  // Music files often carry artwork as a picture stream. It is ignored and never stored.
  const real = streams.filter((stream) => !stream.disposition?.attached_pic);
  return {
    audio: real.find((stream) => stream.codec_type === "audio"),
    video: real.find((stream) => stream.codec_type === "video"),
    duration: Number(format.duration) || 0,
  };
}

/** Length from a full decode. Headers can be wrong, and browser recordings have none. */
async function decodedSeconds(path, mime) {
  const progress = await ffmpeg(
    [
      ...input(path, mime),
      "-map",
      "0:a:0",
      "-progress",
      "pipe:1",
      "-stats_period",
      "30",
      "-f",
      "null",
      "-",
    ],
    120_000,
  );
  const seconds =
    Number(
      progress
        .match(/out_time_us=(\d+)/g)
        ?.at(-1)
        ?.split("=")[1],
    ) / 1e6;
  if (!(seconds > 0)) invalid();
  return seconds;
}

async function magic(path) {
  const file = await open(path);
  try {
    const { size } = await file.stat();
    const head = Buffer.alloc(16);
    await file.read(head, 0, 16, 0);
    if (
      head.toString("latin1", 0, 4) === "RIFF" &&
      head.toString("latin1", 8, 12) === "WAVE"
    )
      return ["audio/wav"];
    if (
      head.toString("latin1", 4, 8) === "ftyp" ||
      ["moov", "wide", "mdat"].includes(head.toString("latin1", 4, 8))
    )
      return ["audio/mp4", "video/mp4", "video/quicktime"];
    if (head.readUInt32BE(0) === 0x1a45dfa3) return ["audio/webm"];
    if (head.readUInt32BE(0) === 0x89504e47) return ["image/png"];
    if (head[0] === 0xff && head[1] === 0xd8) return ["image/jpeg"];
    if (
      head.toString("latin1", 0, 3) === "ID3" ||
      (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)
    )
      return ["audio/mpeg"];
    if (head.readUInt32BE(0) === 0x504b0304) {
      // The end record sits in the last 22 bytes plus an optional comment. Without it the file was cut off.
      const tail = Buffer.alloc(Math.min(size, 65_557));
      await file.read(tail, 0, tail.length, size - tail.length);
      if (tail.lastIndexOf(Buffer.from("504b0506", "hex")) < 0) invalid();
      return ["application/zip"];
    }
    return [];
  } finally {
    await file.close();
  }
}

const aac = [
  "-map_metadata",
  "-1",
  "-map_chapters",
  "-1",
  "-c:a",
  "aac",
  "-b:a",
  "128k",
  "-ar",
  "44100",
  "-ac",
  "2",
  "-movflags",
  "+faststart",
];

async function audioFile(path) {
  const { audio, duration } = await inspect(path, "audio/mp4");
  if (!audio || !(duration > 0)) invalid();
  return {
    local: path,
    contentType: "audio/mp4",
    codec: audio.codec_name,
    durationSec: duration,
  };
}

async function audioInput(path, mime, maxSeconds) {
  const { audio, video } = await inspect(path, mime);
  if (!audio || video) invalid();
  if (!audioCodecs.test(audio.codec_name))
    throw new Rejection("unsupported_media");
  const seconds = await decodedSeconds(path, mime);
  if (seconds > maxSeconds) throw new Rejection("too_long");
  return { codec: audio.codec_name, seconds };
}

async function master({ path, mime, directory, ticket }) {
  if (mime === "application/zip")
    return { master: { local: path, contentType: mime } };
  const { codec, seconds } = await audioInput(path, mime, ticket.max_seconds);
  const length = Math.min(ticket.options.previewLengthSec, seconds);
  const start = Math.min(ticket.options.previewStartSec, seconds - length);
  const fade = Math.min(0.6, length / 4);
  const preview = join(directory, "preview.m4a");
  await ffmpeg([
    "-ss",
    start.toFixed(3),
    "-t",
    length.toFixed(3),
    ...input(path, mime),
    "-map",
    "0:a:0",
    "-af",
    `afade=t=in:d=0.02,afade=t=out:st=${(length - fade).toFixed(3)}:d=${fade.toFixed(3)}`,
    ...aac,
    "-f",
    "ipod",
    preview,
  ]);
  return {
    master: { local: path, contentType: mime, codec, durationSec: seconds },
    preview: await audioFile(preview),
  };
}

/**
 * `leadMs` is how much of the recording came before the beat's first sample. Positive trims the
 * voice, negative delays it. Without headphones the microphone already heard the beat, so the
 * caller sends `withBeat: false` and the beat is not added a second time.
 */
async function take({ path, mime, directory, ticket, beat }) {
  const { leadMs, withBeat } = ticket.options;
  // The lead is trimmed away, so it does not count towards the limit.
  await audioInput(
    path,
    mime,
    ticket.max_seconds + Math.max(0, leadMs) / 1000 + 1,
  );
  const align =
    leadMs >= 0
      ? `atrim=start=${leadMs / 1000},asetpts=PTS-STARTPTS`
      : `adelay=${-leadMs}:all=1`;
  const voice =
    `aresample=44100,${align},aformat=channel_layouts=stereo,highpass=f=80,` +
    "acompressor=threshold=-22dB:ratio=3:attack=8:release=120,loudnorm=I=-15:TP=-2:LRA=9,aresample=44100";
  const mixed = join(directory, "take.m4a");
  await ffmpeg(
    [
      ...input(path, mime),
      ...(withBeat
        ? [
            ...input(beat.path, beat.mime),
            "-filter_complex",
            `[0:a:0]${voice}[voice];[1:a:0]aresample=44100,aformat=channel_layouts=stereo,volume=-4dB[beat];` +
              "[voice][beat]amix=inputs=2:duration=shortest:normalize=0,alimiter=limit=0.94:level=0[out]",
            "-map",
            "[out]",
          ]
        : ["-map", "0:a:0", "-af", `${voice},alimiter=limit=0.94:level=0`]),
      "-t",
      String(ticket.max_seconds),
      ...aac,
      "-f",
      "ipod",
      mixed,
    ],
    120_000,
  );
  return { audio: await audioFile(mixed) };
}

let toneMapping;
/** iPhones film in HDR by default. Without this the colours turn grey on a normal player. */
async function toneMap(transfer) {
  if (!["arib-std-b67", "smpte2084"].includes(transfer)) return "";
  toneMapping ??= run("ffmpeg", ["-hide_banner", "-filters"]).then((list) =>
    / zscale /.test(list),
  );
  if (!(await toneMapping)) return "";
  return "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,";
}

/**
 * Every option is optional: `startSec` and `lengthSec` cut the clip, `coverSec` picks the poster, and
 * `beatId` puts that beat under it from `beatStartSec`. Positions are seconds in the uploaded file.
 * A beat that is shorter than the clip starts over.
 */
async function video({ path, mime, directory, ticket, beat }) {
  const source = await inspect(path, mime);
  if (!source.video) invalid();
  const {
    startSec = 0,
    lengthSec = source.duration - startSec,
    coverSec = startSec + 1,
    beatStartSec = 0,
    voiceVolume = 1,
    beatVolume = 1,
  } = ticket.options;
  const mixed = beat !== undefined && beatVolume > 0;
  if (!source.audio && !mixed) throw new Rejection("no_sound");
  if (
    !videoCodecs.test(source.video.codec_name) ||
    (source.audio && !audioCodecs.test(source.audio.codec_name))
  )
    throw new Rejection("unsupported_media");
  if (Math.max(source.video.width, source.video.height) > maxVideoEdge)
    invalid();
  if (startSec >= source.duration) invalid();
  const length = Math.min(lengthSec, source.duration - startSec);
  // Half a second of slack: a 60 second pick is often 60.03 seconds long.
  if (length > ticket.max_seconds + 0.5) throw new Rejection("too_long");
  const seconds = Math.min(length, ticket.max_seconds).toFixed(3);
  const rotation =
    source.video.side_data_list?.find((data) => "rotation" in data)?.rotation ??
    0;
  const turned = Math.abs(rotation) % 180 === 90;
  const landscape = turned
    ? source.video.height > source.video.width
    : source.video.width > source.video.height;
  const [boxWidth, boxHeight] = landscape ? [1280, 720] : [720, 1280];
  const output = join(directory, "video.mp4");
  const stereo = "aresample=44100,aformat=channel_layouts=stereo";
  const voice = `[0:${source.audio?.index}]${stereo},volume=${voiceVolume}`;
  const picture = `[0:${source.video.index}]${await toneMap(source.video.color_transfer)}scale='min(${boxWidth},iw)':'min(${boxHeight},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=30,format=yuv420p[picture]`;
  const beatLength = mixed ? await decodedSeconds(beat.path, beat.mime) : 0;
  // Looped in memory rather than by reading the file again, which leaves a gap at the seam.
  const music = `[1:a:0]${stereo},aloop=loop=-1:size=${Math.floor(beatLength * 44100)},atrim=start=${(beatStartSec % (beatLength || 1)).toFixed(3)},asetpts=PTS-STARTPTS,volume=${beatVolume}`;
  const sound = !mixed
    ? `${voice}[sound]`
    : source.audio && voiceVolume > 0
      ? `${voice},apad[voice];${music}[music];[voice][music]amix=inputs=2:duration=shortest:normalize=0,alimiter=limit=0.94:level=0[sound]`
      : `${music}[sound]`;
  await ffmpeg(
    [
      ...(startSec > 0 ? ["-ss", startSec.toFixed(3)] : []),
      ...input(path, mime),
      ...(mixed ? input(beat.path, beat.mime) : []),
      "-filter_complex",
      `${picture};${sound}`,
      "-map",
      "[picture]",
      "-map",
      "[sound]",
      "-t",
      seconds,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-profile:v",
      "high",
      "-crf",
      "23",
      "-maxrate",
      "2500k",
      "-bufsize",
      "5000k",
      "-g",
      "60",
      ...aac,
      "-f",
      "mp4",
      output,
    ],
    300_000,
  );
  const result = await inspect(output, "video/mp4");
  if (!(result.duration > 0)) invalid();
  const poster = join(directory, "poster.jpg");
  const track = join(directory, "sound.m4a");
  // The last frame starts a little before the end of the file.
  const cover = Math.min(
    Math.max(0, coverSec - startSec),
    Math.max(0, result.duration - 0.2),
  );
  await ffmpeg([
    "-ss",
    cover.toFixed(3),
    ...input(output, "video/mp4"),
    "-frames:v",
    "1",
    "-q:v",
    "4",
    "-f",
    "mjpeg",
    poster,
  ]);
  await ffmpeg([
    ...input(output, "video/mp4"),
    "-map",
    "0:a:0",
    "-c:a",
    "copy",
    "-movflags",
    "+faststart",
    "-f",
    "ipod",
    track,
  ]);
  const { width, height } = result.video;
  return {
    video: {
      local: output,
      contentType: "video/mp4",
      codec: "h264",
      durationSec: result.duration,
      width,
      height,
    },
    poster: {
      local: poster,
      contentType: "image/jpeg",
      codec: "mjpeg",
      width,
      height,
    },
    audio: await audioFile(track),
  };
}

/** Phone photos carry the place they were taken. The new file has pixels only. */
async function photo({ path, mime, directory }, role, filter) {
  const { video: source } = await inspect(path, mime);
  if (!source || !(source.width > 0 && source.height > 0)) invalid();
  if (source.width * source.height > maxPhotoPixels)
    throw new Rejection("too_large");
  const output = join(directory, "photo.jpg");
  await ffmpeg([
    ...input(path, mime),
    "-frames:v",
    "1",
    "-vf",
    `${filter},format=yuvj420p`,
    "-map_metadata",
    "-1",
    "-q:v",
    "3",
    "-f",
    "mjpeg",
    output,
  ]);
  const { video: result } = await inspect(output, "image/jpeg");
  return {
    [role]: {
      local: output,
      contentType: "image/jpeg",
      codec: "mjpeg",
      width: result.width,
      height: result.height,
    },
  };
}

const kinds = {
  master,
  take,
  video,
  avatar: (job) =>
    photo(
      job,
      "avatar",
      "scale=512:512:force_original_aspect_ratio=increase,crop=512:512",
    ),
  cover: (job) =>
    photo(
      job,
      "cover",
      "scale='min(1440,iw)':'min(1440,ih)':force_original_aspect_ratio=decrease",
    ),
};

/** Returns the files to store, by role. `beat` is the local copy of the beat a take was sung over. */
export async function processUpload(job) {
  const detected = await magic(job.path);
  if (!detected.includes(job.mime))
    throw new Rejection(
      detected.length ? "invalid_media" : "unsupported_media",
    );
  const files = await kinds[job.ticket.kind](job);
  for (const file of Object.values(files))
    file.bytes = (await stat(file.local)).size;
  return files;
}
