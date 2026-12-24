import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CONTACT_EMAIL, LEGAL_PAGES, LEGAL_REVIEWED, LEGAL_VERSION, LegalPageName } from "@/src/legal/content";
import { TERMS_VERSION } from "@/src/auth/terms";

const root = join(__dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
const details = JSON.parse(read("docs/legal/details.json"));

// Both clients show generated copies. Run `bun run legal` in apps/web-dashboard after a change.
test("the app and the website show the same text", () => {
  expect(read("apps/web-dashboard/src/lib/legal-content.ts")).toBe(read("frontend/src/legal/content.ts"));
});

test("the generated text matches docs/legal", () => {
  expect([LEGAL_VERSION, LEGAL_REVIEWED, CONTACT_EMAIL]).toEqual([details.version, details.reviewedByLawyer, details.contactEmail]);
  expect(TERMS_VERSION).toBe(LEGAL_VERSION);
  const fill = (text: string) => text
    .replaceAll("{{OPERATOR}}", details.operator ?? "[Legal name and address, added before launch]")
    .replaceAll("{{CONTACT}}", details.contactEmail ?? "[contact address, added before launch]");
  for (const [name, { title, sections }] of Object.entries(LEGAL_PAGES) as [LegalPageName, (typeof LEGAL_PAGES)[LegalPageName]][]) {
    const text = [`# ${title}`, ...sections.flatMap(({ heading, blocks }) => [
      ...(heading ? [`## ${heading}`] : []),
      ...blocks.map(({ text: paragraph, list }) => paragraph ?? list!.map((item) => `- ${item}`).join("\n")),
    ])].join("\n\n");
    expect(text).toBe(fill(read(`docs/legal/${name}.md`)).trim());
  }
});
