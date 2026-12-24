# Legal texts

`privacy.md`, `terms.md`, `guidelines.md` and `copyright.md` are the source of the legal pages in the app (`/legal/...`) and on the website (`/legal/...`). They are drafts written without a lawyer. Each page says so until `reviewedByLawyer` in `details.json` is true.

After a change, run `bun run legal` in `apps/web-dashboard`. It writes both clients' copies. A test in `frontend` fails when they are out of date.

- A text may use `# title`, `## section`, paragraphs and `- ` lists. Nothing else is rendered.
- `{{OPERATOR}}` and `{{CONTACT}}` come from `details.json`. While they are null, the pages show that the detail is missing, and the app shows no contact address.
- Change `version` whenever the meaning changes. New accounts store the version they accepted. People who already have an account are not asked again yet.

## Before strangers can sign up

1. Fill in `operator` with the legal name and postal address, and `contactEmail` with an address that somebody reads every day. Apple and the DSA both require published contact details.
2. Have a lawyer check all four texts for Romania and the EU, above all the minimum age, the consumer rules for digital goods, the licence in the terms and the retention times.
3. Name the email provider in `privacy.md`, and sign the data processing agreements with every provider listed there.
4. For US takedown protection, register a DMCA agent (USD 6, renewed every three years).
