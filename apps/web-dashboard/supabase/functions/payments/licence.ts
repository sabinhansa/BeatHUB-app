// Renders the licence a buyer receives. The words live here, the facts come from the snapshot the
// database took when the order was paid.
//
// The wording is a plain-language draft. A lawyer has to approve it before real sales.
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, rgb } from "pdf-lib";
import { BOLD, REGULAR } from "./fonts.ts";

export interface Terms {
  streams: number | null;
  copies: number | null;
  musicVideos: number | null;
  radio: boolean;
  performances: number | null;
  stems: boolean;
  creditRequired: boolean;
}

export interface LicenceDocument {
  template: "lease-v1" | "exclusive-v1" | "free-v1" | "kit-v1";
  number: string;
  issuedAt: string;
  orderId: string;
  licensor: { name: string; handle: string };
  licensee: string;
  title: string;
  type: string;
  bpm: number | null;
  musicalKey: string | null;
  option: string;
  files: string[];
  terms: Terms | null;
  priceCents: number;
  currency: string;
}

const count = (value: number | null) =>
  value === null
    ? "Unlimited"
    : value === 0
      ? "Not included"
      : value.toLocaleString("en-US");

const yes = (value: boolean) => (value ? "Included" : "Not included");

export function limits(terms: Terms): [string, string][] {
  return [
    ["Audio streams", count(terms.streams)],
    ["Copies sold or downloaded", count(terms.copies)],
    ["Music videos", count(terms.musicVideos)],
    ["Paid live performances", count(terms.performances)],
    ["Radio broadcasting", yes(terms.radio)],
    ["Stems", yes(terms.stems)],
    ["Credit", terms.creditRequired ? "Required" : "Not required"],
  ];
}

export function clauses(doc: LicenceDocument): [string, string][] {
  const seller = doc.licensor.name;
  const credit: [string, string][] = doc.terms?.creditRequired
    ? [
        [
          "Credit",
          `Credit the beat as "Prod. by ${seller}" wherever the song is published and credits can be shown.`,
        ],
      ]
    : [];
  const ending: [string, string][] = [
    [
      "The seller's promise",
      `${seller} confirms that they made this work or hold the rights needed to license it.`,
    ],
    [
      "Refunds",
      "If the purchase is refunded, this license ends and the files may no longer be used.",
    ],
  ];

  if (doc.template === "kit-v1")
    return [
      [
        "What you may do",
        "Use the sounds in your own music, commercial releases included, with no further payment and no limit on the number of songs.",
      ],
      [
        "What you may not do",
        "Resell, share or give away the files themselves, alone or in another pack, or claim that you made them. Do not register an unchanged sound with a content recognition service.",
      ],
      [
        "Ownership",
        `${seller} keeps the copyright in the files. You own the music you make with them.`,
      ],
      ...ending,
    ];

  if (doc.template === "free-v1")
    return [
      [
        "What you may do",
        "Use the tagged file to write, record a demo and decide whether to buy a license. Publishing or earning money from a song needs a paid license.",
      ],
      ["Ownership", `${seller} keeps the copyright in the beat.`],
      ...credit,
      ...ending,
    ];

  const shared: [string, string][] = [
    [
      "What you may not do",
      "Resell, share or give away the beat by itself, claim that you made it, or register the beat with a content recognition service in a way that blocks or claims other people's licensed songs.",
    ],
    [
      "Songwriting",
      "This license does not transfer anybody's share as a songwriter. Agree the split with the seller before you register the song.",
    ],
    ...credit,
    ...ending,
  ];
  if (doc.template === "exclusive-v1")
    return [
      [
        "What you may do",
        "Record, publish and sell songs that use the beat, within the limits above.",
      ],
      [
        "What exclusive means",
        `From the date above, ${seller} grants no new licenses for this beat. Licenses granted before that date stay valid.`,
      ],
      [
        "Ownership",
        `${seller} keeps the copyright in the beat. You own your vocals and your lyrics.`,
      ],
      ...shared,
    ];
  return [
    [
      "What you may do",
      "Record one song that uses the beat, and publish and sell it, within the limits above. If the song passes a limit, buy a bigger license.",
    ],
    [
      "Not exclusive",
      `${seller} can license the same beat to other people. If somebody later buys it exclusively, your license stays valid.`,
    ],
    [
      "Ownership",
      `${seller} keeps the copyright in the beat. You own your vocals and your lyrics.`,
    ],
    ...shared,
  ];
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  let line = "";
  for (let word of text.split(/\s+/).filter(Boolean)) {
    while (font.widthOfTextAtSize(word, size) > width) {
      let cut = word.length - 1;
      while (font.widthOfTextAtSize(word.slice(0, cut), size) > width) cut -= 1;
      if (line) lines.push(line);
      line = "";
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 56;
const ink = rgb(0.07, 0.09, 0.13);
const soft = rgb(0.38, 0.42, 0.48);
const accent = rgb(0.04, 0.42, 0.85);

/** `test` marks a document from Stripe's test mode, where nobody paid anything. */
export async function renderLicence(
  doc: LicenceDocument,
  test: boolean,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  // Embedded whole: fontkit's own subsetting fails in the Edge runtime.
  const regular = await pdf.embedFont(REGULAR);
  const bold = await pdf.embedFont(BOLD);
  const issued = new Date(doc.issuedAt);
  pdf.setTitle(`BeatHUB license ${doc.number}`);
  pdf.setCreator("BeatHUB");
  pdf.setCreationDate(issued);
  pdf.setModificationDate(issued);

  const width = A4[0] - MARGIN * 2;
  let page = pdf.addPage(A4);
  let y = A4[1] - MARGIN;
  const write = (
    text: string,
    {
      font = regular,
      size = 10,
      color = ink,
      x = 0,
      max = width,
    }: {
      font?: PDFFont;
      size?: number;
      color?: ReturnType<typeof rgb>;
      x?: number;
      max?: number;
    } = {},
  ) => {
    for (const line of wrap(text, font, size, max - x)) {
      if (y < MARGIN + 36) {
        page = pdf.addPage(A4);
        y = A4[1] - MARGIN;
      }
      y -= size * 1.45;
      page.drawText(line, { x: MARGIN + x, y, size, font, color });
    }
  };
  const row = (label: string, value: string) => {
    if (y < MARGIN + 60) {
      page = pdf.addPage(A4);
      y = A4[1] - MARGIN;
    }
    const top = y;
    write(label, { color: soft, max: 160 });
    const after = y;
    y = top;
    write(value, { x: 170 });
    y = Math.min(y, after) - 2;
  };
  const heading = (text: string) => {
    y -= 12;
    write(text, { font: bold, size: 11 });
    y -= 2;
  };

  write("BeatHUB", { font: bold, size: 12, color: accent });
  y -= 4;
  write(
    doc.template === "exclusive-v1"
      ? "Exclusive license"
      : doc.template === "kit-v1"
        ? "Royalty free license"
        : "License",
    { font: bold, size: 22 },
  );
  y -= 8;
  row("License number", doc.number);
  row(
    "Date",
    issued.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }),
  );
  row(
    "Seller (licensor)",
    `${doc.licensor.name} (@${doc.licensor.handle} on BeatHUB)`,
  );
  row("Buyer (licensee)", doc.licensee);
  row(
    "Work",
    [
      `"${doc.title}"`,
      doc.bpm && `${doc.bpm} BPM`,
      doc.musicalKey && `key of ${doc.musicalKey}`,
    ]
      .filter(Boolean)
      .join(", "),
  );
  row("License type", doc.option);
  if (doc.type === "beat")
    row(
      "Files",
      doc.files
        .map((file) => (file === "Tagged" ? "MP3 with producer tag" : file))
        .join(", "),
    );
  row(
    "Price",
    doc.priceCents
      ? `${(doc.priceCents / 100).toFixed(2)} ${doc.currency.toUpperCase()}, before tax`
      : "Free",
  );

  if (doc.terms && doc.template !== "free-v1") {
    heading("Limits");
    for (const [label, value] of limits(doc.terms)) row(label, value);
  }
  for (const [title, text] of clauses(doc)) {
    // Keep a heading with the text under it.
    if (y < MARGIN + 90) {
      page = pdf.addPage(A4);
      y = A4[1] - MARGIN;
    }
    heading(title);
    write(text);
  }

  const pages = pdf.getPages();
  pages.forEach((each, index) => {
    each.drawText(`${doc.number}   Page ${index + 1} of ${pages.length}`, {
      x: MARGIN,
      y: 32,
      size: 8,
      font: regular,
      color: soft,
    });
    if (test)
      each.drawText(
        "TEST PURCHASE. Nothing was paid and no rights are granted.",
        {
          x: MARGIN,
          y: 44,
          size: 8,
          font: bold,
          color: rgb(0.8, 0.1, 0.1),
        },
      );
  });
  return pdf.save();
}
