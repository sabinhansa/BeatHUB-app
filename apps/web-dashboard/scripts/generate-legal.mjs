// Writes the legal pages of the app and the website from docs/legal.
import { readFileSync, writeFileSync } from "node:fs";
import { format } from "prettier";

const root = new URL("../../../", import.meta.url);
const source = (name) =>
  readFileSync(new URL(`docs/legal/${name}`, root), "utf8").replaceAll(
    "\r\n",
    "\n",
  );
const { version, reviewedByLawyer, operator, contactEmail } = JSON.parse(
  source("details.json"),
);
const fill = (text) =>
  text
    .replaceAll(
      "{{OPERATOR}}",
      operator ?? "[Legal name and address, added before launch]",
    )
    .replaceAll(
      "{{CONTACT}}",
      contactEmail ?? "[contact address, added before launch]",
    );

function parse(name) {
  const page = { title: "", sections: [{ heading: null, blocks: [] }] };
  for (const chunk of fill(source(`${name}.md`))
    .trim()
    .split(/\n{2,}/)) {
    if (chunk.startsWith("# ")) page.title = chunk.slice(2);
    else if (chunk.startsWith("## "))
      page.sections.push({ heading: chunk.slice(3), blocks: [] });
    else if (chunk.startsWith("- "))
      page.sections.at(-1).blocks.push({
        list: chunk.split("\n").map((line) => {
          if (!line.startsWith("- "))
            throw new Error(`${name}.md: one line per list item: ${line}`);
          return line.slice(2);
        }),
      });
    else page.sections.at(-1).blocks.push({ text: chunk });
  }
  if (!page.title) throw new Error(`${name}.md needs a title`);
  return page;
}

const names = ["terms", "privacy", "guidelines", "copyright"];
const pages = Object.fromEntries(names.map((name) => [name, parse(name)]));
const code = `// Generated from docs/legal by \`bun run legal\` in apps/web-dashboard. Do not edit.
export type LegalPageName = ${names.map((name) => JSON.stringify(name)).join(" | ")};
export interface LegalBlock { text?: string; list?: string[] }
export interface LegalPage { title: string; sections: { heading: string | null; blocks: LegalBlock[] }[] }

/** Stored with each acceptance of the terms. */
export const LEGAL_VERSION = ${JSON.stringify(version)};
/** False until a lawyer has checked the texts. The pages then say that they are drafts. */
export const LEGAL_REVIEWED: boolean = ${reviewedByLawyer === true};
/** Where people can write to us, or null while no address is set. */
export const CONTACT_EMAIL: string | null = ${JSON.stringify(contactEmail)};

export const LEGAL_PAGES: Record<LegalPageName, LegalPage> = ${JSON.stringify(pages)};
`;
for (const target of [
  "frontend/src/legal/content.ts",
  "apps/web-dashboard/src/lib/legal-content.ts",
])
  writeFileSync(
    new URL(target, root),
    await format(code, { parser: "typescript" }),
  );
console.log(`Wrote the legal pages, version ${version}.`);
