// Writes the TypeScript types for the public schema from the running playground database.
// `--check` fails when the committed file is out of date.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { format } from "prettier";
import { playground } from "./playground-targets.mjs";

const target = fileURLToPath(
  new URL("../../../frontend/src/contracts/database.ts", import.meta.url),
);
const url = `postgresql://postgres:postgres@127.0.0.1:${playground.db}/postgres`;
const raw = execFileSync(
  "supabase",
  ["gen", "types", "typescript", "--db-url", url, "--schema", "public"],
  { encoding: "utf8", shell: process.platform === "win32" },
);
const header = `// Generated from the migrations by \`bun run db:types\` in apps/web-dashboard. Do not edit.
// The \`*_v1\` functions return Json; their shapes are in m1.ts and catalog.ts.
`;
const next = await format(header + raw, {
  parser: "typescript",
  printWidth: 140,
});
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8").replaceAll("\r\n", "\n") !== next) {
    console.error("database.ts is out of date. Run `bun run db:types`.");
    process.exitCode = 1;
  } else console.log("database.ts matches the migrations.");
} else {
  writeFileSync(target, next);
  console.log(`Wrote ${target}`);
}
