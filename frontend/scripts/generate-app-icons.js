#!/usr/bin/env node
/**
 * Generates the BeatHUB app icon, Android adaptive foreground, splash mark, in-app mark and web
 * favicon from the owner-approved Play B / Night Volt SVG (issue 32).
 *
 *   node ./scripts/generate-app-icons.js          write the PNGs into assets/images/
 *   node ./scripts/generate-app-icons.js --check  exit 1 if a committed PNG differs from a fresh render
 *
 * The source is flat geometry: one ground <rect> and <path>s made only of straight segments
 * (M/L/H/V/Z), filled nonzero or evenodd, plus one thin stroke that seals the seams between the
 * lime face and the purple side. This script rasterizes that subset directly (16 sub-scanlines per
 * pixel with exact horizontal span coverage) and encodes PNGs with Node's zlib, so it needs no
 * native image library and gives byte-identical output on every machine. Anything outside the
 * subset throws, so a changed source cannot render silently wrong.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const FRONTEND = path.resolve(__dirname, "..");
const SOURCE = path.resolve(FRONTEND, "../design/app-icon/play-b-volt.svg");
const OUT_DIR = path.join(FRONTEND, "assets/images");

/** Every output: size in px, the source window it shows, and whether the ground is painted. */
const OUTPUTS = [
  // iOS and the Expo default icon: opaque, full square, ground edge to edge.
  { file: "icon.png", size: 1024, window: [0, 0, 1024, 1024], ground: true },
  // Android adaptive foreground: the mark on a transparent 108dp layer; app.json supplies the ground.
  { file: "adaptive-icon.png", size: 1024, window: [0, 0, 1024, 1024], ground: false },
  // Native splash image: same framing as the adaptive layer, so the mark sits inside the
  // Android 12+ splash circle. The launch animation renders play-b-mark.png at the matching size.
  { file: "splash-image.png", size: 1024, window: [0, 0, 1024, 1024], ground: false },
  // In-app mark (launch animation, Welcome, Logo): the centre half of the source, transparent.
  { file: "play-b-mark.png", size: 512, window: [256, 256, 768, 768], ground: false },
  // Web favicon: opaque, full square.
  { file: "favicon.png", size: 48, window: [0, 0, 1024, 1024], ground: true },
];

const SUBSAMPLES = 16;

// ---------------------------------------------------------------------------------------------
// SVG subset parsing

function attr(tag, name) {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return match ? match[1] : undefined;
}

function hexColor(value) {
  if (!/^#[0-9a-fA-F]{6}$/.test(value || "")) throw new Error(`Unsupported colour: ${value}`);
  const n = parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Parses an absolute or relative M/L/H/V/Z path into closed or open polylines. */
function parsePath(d) {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
  const subpaths = [];
  let current = null;
  let x = 0;
  let y = 0;
  let command = null;
  let i = 0;
  const num = () => {
    const value = Number(tokens[i++]);
    if (!Number.isFinite(value)) throw new Error("Malformed path number");
    return value;
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) command = tokens[i++];
    if (!command) throw new Error("Path data must start with a command");
    const relative = command === command.toLowerCase();
    switch (command.toUpperCase()) {
      case "M": {
        const nx = num();
        const ny = num();
        x = relative ? x + nx : nx;
        y = relative ? y + ny : ny;
        current = { points: [[x, y]], closed: false };
        subpaths.push(current);
        command = relative ? "l" : "L"; // implicit lineto after the first pair
        break;
      }
      case "L": {
        const nx = num();
        const ny = num();
        x = relative ? x + nx : nx;
        y = relative ? y + ny : ny;
        current.points.push([x, y]);
        break;
      }
      case "H": {
        const nx = num();
        x = relative ? x + nx : nx;
        current.points.push([x, y]);
        break;
      }
      case "V": {
        const ny = num();
        y = relative ? y + ny : ny;
        current.points.push([x, y]);
        break;
      }
      case "Z": {
        current.closed = true;
        [x, y] = current.points[0];
        command = null;
        break;
      }
      default:
        throw new Error(`Unsupported path command "${command}" (only straight segments are rasterized)`);
    }
  }
  return subpaths;
}

/** Returns the ground colour and an ordered list of paint layers: { edges, rule, color }. */
function parseSvg(svg) {
  const viewBox = attr(svg.match(/<svg[^>]*>/)[0], "viewBox");
  if (viewBox !== "0 0 1024 1024") throw new Error(`Expected a 1024 viewBox, found ${viewBox}`);
  if (/<(circle|ellipse|polygon|polyline|line|g|use|linearGradient|radialGradient|filter|image|text)\b/.test(svg)) {
    throw new Error("The source uses an element outside the supported flat subset");
  }
  const rects = svg.match(/<rect\b[^>]*>/g) || [];
  if (rects.length !== 1) throw new Error("Expected exactly one ground <rect>");
  const ground = hexColor(attr(rects[0], "fill"));

  const layers = [];
  for (const tag of svg.match(/<path\b[^>]*>/g) || []) {
    const subpaths = parsePath(attr(tag, "d"));
    const fill = attr(tag, "fill");
    const stroke = attr(tag, "stroke");
    if (fill && fill !== "none") {
      const rule = attr(tag, "fill-rule") === "evenodd" ? "evenodd" : "nonzero";
      const edges = [];
      for (const sub of subpaths) {
        const pts = sub.points;
        for (let k = 0; k < pts.length; k++) edges.push([pts[k], pts[(k + 1) % pts.length]]);
      }
      layers.push({ edges, rule, color: hexColor(fill) });
    }
    if (stroke && stroke !== "none") {
      const half = Number(attr(tag, "stroke-width") || "1") / 2;
      const edges = [];
      for (const sub of subpaths) {
        const pts = sub.closed ? [...sub.points, sub.points[0]] : sub.points;
        for (let k = 0; k + 1 < pts.length; k++) {
          const [a, b] = [pts[k], pts[k + 1]];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (len === 0) continue;
          const nx = (-(b[1] - a[1]) / len) * half;
          const ny = ((b[0] - a[0]) / len) * half;
          const quad = [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]];
          for (let q = 0; q < 4; q++) edges.push([quad[q], quad[(q + 1) % 4]]);
        }
      }
      // Butt-capped segment quads painted nonzero: overlapping quads stay solid.
      layers.push({ edges, rule: "nonzero", color: hexColor(stroke) });
    }
  }
  return { ground, layers };
}

// ---------------------------------------------------------------------------------------------
// Rasterizing

/** Coverage (0..1) of one layer for every pixel of a size x size image showing `window`. */
function coverage(layer, size, window) {
  const [wx0, wy0, wx1, wy1] = window;
  const scale = size / (wx1 - wx0);
  const edges = layer.edges
    .map(([a, b]) => {
      const ax = (a[0] - wx0) * scale;
      const ay = (a[1] - wy0) * scale;
      const bx = (b[0] - wx0) * scale;
      const by = (b[1] - wy0) * scale;
      if (ay === by) return null;
      return ay < by ? { y0: ay, y1: by, x0: ax, x1: bx, dir: 1 } : { y0: by, y1: ay, x0: bx, x1: ax, dir: -1 };
    })
    .filter(Boolean);
  const out = new Float64Array(size * size);
  const weight = 1 / SUBSAMPLES;
  const crossings = [];
  for (let row = 0; row < size; row++) {
    for (let s = 0; s < SUBSAMPLES; s++) {
      const sy = row + (s + 0.5) / SUBSAMPLES;
      crossings.length = 0;
      for (const e of edges) {
        if (sy < e.y0 || sy >= e.y1) continue;
        crossings.push([e.x0 + ((sy - e.y0) / (e.y1 - e.y0)) * (e.x1 - e.x0), e.dir]);
      }
      if (crossings.length < 2) continue;
      crossings.sort((p, q) => p[0] - q[0]);
      let winding = 0;
      for (let c = 0; c < crossings.length - 1; c++) {
        winding += crossings[c][1];
        const inside = layer.rule === "evenodd" ? (c + 1) % 2 === 1 : winding !== 0;
        if (!inside) continue;
        addSpan(out, row * size, size, crossings[c][0], crossings[c + 1][0], weight);
      }
    }
  }
  return out;
}

function addSpan(out, offset, size, xa, xb, weight) {
  const x0 = Math.max(0, xa);
  const x1 = Math.min(size, xb);
  if (x1 <= x0) return;
  const first = Math.floor(x0);
  const last = Math.min(size - 1, Math.floor(x1));
  if (first === last) {
    out[offset + first] += (x1 - x0) * weight;
    return;
  }
  out[offset + first] += (first + 1 - x0) * weight;
  for (let px = first + 1; px < last; px++) out[offset + px] += weight;
  if (last < size) out[offset + last] += (x1 - last) * weight;
}

/** Composites ground (optional) and layers with source-over; returns straight-alpha RGBA bytes. */
function render(parsed, { size, window, ground }) {
  const pr = new Float64Array(size * size);
  const pg = new Float64Array(size * size);
  const pb = new Float64Array(size * size);
  const pa = new Float64Array(size * size);
  if (ground) {
    pr.fill(parsed.ground[0] / 255);
    pg.fill(parsed.ground[1] / 255);
    pb.fill(parsed.ground[2] / 255);
    pa.fill(1);
  }
  for (const layer of parsed.layers) {
    const cov = coverage(layer, size, window);
    const [r, g, b] = layer.color.map((v) => v / 255);
    for (let p = 0; p < cov.length; p++) {
      const a = Math.min(1, cov[p]);
      if (a <= 0) continue;
      pr[p] = r * a + pr[p] * (1 - a);
      pg[p] = g * a + pg[p] * (1 - a);
      pb[p] = b * a + pb[p] * (1 - a);
      pa[p] = a + pa[p] * (1 - a);
    }
  }
  const rgba = Buffer.alloc(size * size * 4);
  for (let p = 0; p < pa.length; p++) {
    const a = pa[p];
    const un = a > 0 ? 1 / a : 0;
    rgba[p * 4] = Math.round(Math.min(1, pr[p] * un) * 255);
    rgba[p * 4 + 1] = Math.round(Math.min(1, pg[p] * un) * 255);
    rgba[p * 4 + 2] = Math.round(Math.min(1, pb[p] * un) * 255);
    rgba[p * 4 + 3] = Math.round(a * 255);
  }
  return rgba;
}

// ---------------------------------------------------------------------------------------------
// PNG encoding (8-bit RGB when opaque, RGBA otherwise)

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(rgba, size, opaque) {
  const channels = opaque ? 3 : 4;
  const raw = Buffer.alloc((size * channels + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * channels + 1);
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const src = (y * size + x) * 4;
      const dst = rowStart + 1 + x * channels;
      for (let ch = 0; ch < channels; ch++) raw[dst + ch] = rgba[src + ch];
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = opaque ? 2 : 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------------------------

function renderOutput(output, svg = fs.readFileSync(SOURCE, "utf8")) {
  const parsed = parseSvg(svg);
  return encodePng(render(parsed, output), output.size, output.ground);
}

function main() {
  const check = process.argv.includes("--check");
  const svg = fs.readFileSync(SOURCE, "utf8");
  let stale = 0;
  for (const output of OUTPUTS) {
    const png = renderOutput(output, svg);
    const target = path.join(OUT_DIR, output.file);
    if (check) {
      const same = fs.existsSync(target) && fs.readFileSync(target).equals(png);
      if (!same) stale++;
      console.log(`${same ? "ok   " : "STALE"} ${output.file}`);
    } else {
      fs.writeFileSync(target, png);
      console.log(`wrote ${output.file} (${output.size}px, ${png.length} bytes)`);
    }
  }
  if (stale) {
    console.error(`${stale} icon file(s) differ from the source. Run: node ./scripts/generate-app-icons.js`);
    process.exit(1);
  }
}

if (require.main === module) main();

module.exports = { OUTPUTS, SOURCE, OUT_DIR, parseSvg, parsePath, renderOutput };
