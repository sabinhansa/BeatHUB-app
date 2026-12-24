# Safety, moderation and legal pages

Reporting, blocking, takedown notices, moderation decisions, copyright strikes, the word filter, rights declarations and the copy of a person's data. Migration `20261224190000_safety_v1.sql`. Block, mute and visibility rules are in [Sandbox moderation](sandbox-moderation.md).

**Tested on local databases and in a desktop browser only.** The hosted project does not have this migration until the Database lane applies it, and no phone has run the screens. The legal texts in [`docs/legal`](legal/README.md) are drafts no lawyer has read.

## How it works

1. A member reports a post, comment, listing, profile or message with a reason. The words at that moment are kept with the report. Reporting the same thing twice returns the first report.
2. Anyone, with or without an account, sends a takedown notice at `/legal/takedown` on the website and gets a reference to check the answer.
3. A moderator opens the dashboard at `/admin`, tab Moderation, signed in with an email code. A password session is refused.
4. The moderator removes the content, warns the person or suspends the account, with a ground and a written reason. All open reports about that content close. Or they dismiss the report.
5. The person sees the decision in the app under Privacy and safety and can appeal once within six months. A moderator answers. Taking a decision back restores the content.

Rules worth knowing:

- A copyright removal is a strike for twelve months. At three strikes the dashboard recommends suspension. A person decides, never the software.
- The person who was reported is never told who did it.
- Every upload confirms that the person holds the rights and says whether it has no samples, royalty-free samples or cleared samples.
- Names, bios, posts, listings and comments with a blocked word are refused with `objectionable_content`. The list is short on purpose and moderators edit it. Sounds and pictures are not scanned.
- Reports are deleted two years after they are handled, notices after three. Deleting an account clears its name, note and words from reports at once.
- Removing a listing stops new sales. People who already bought it keep their files. Refunds are a separate step in [Payments](payments.md).

## Functions

Tables are in `private` with row level security and no client grants, `service_role` included. Clients use these functions:

| Who | Functions |
| --- | --- |
| Member | `report_content_v1`, `list_my_reports_v1`, `list_my_decisions_v1`, `appeal_decision_v1`, `declare_rights_v1`, `list_blocked_people_v1`, `export_my_data_v1` |
| Moderator | `moderation_queue_v1`, `inspect_content_v1`, `find_content_v1`, `moderate_v1`, `review_decision_v1`, `reject_takedown_notice_v1`, `resolve_report_v1`, `list_blocked_terms_v1`, `set_blocked_term_v1` |
| Anyone | `submit_takedown_notice_v1`, `takedown_notice_status_v1` |

Shapes are in `frontend/src/contracts/safety.ts` and `apps/web-dashboard/src/lib/safety-api.ts`. Errors: `not_found`, `forbidden`, `already_decided`, `slow_down` for too many reports or notices, and `22023` with a code such as `invalid_notice` for input the server refuses.

## Adding a feature

- **New content type.** Create `private.safety_target_<type>_v1(target uuid, as_viewer boolean)` returning `{authorId, text}` or null, and `private.safety_remove_<type>_v1(target uuid, removed boolean)` returning boolean. They are found by name.
- **New personal data.** Create `private.export_section_<name>_v1(person uuid)` returning jsonb. It appears in the copy of a person's data. `export_section_orders_v1` is an example.
- **Notices.** A decision sends a `moderation` notification through [Messages](messages.md). It opens the person's list of decisions.

## Rules this follows (checked 2026-12-24)

| Rule | What it asks | State |
| --- | --- | --- |
| [Apple 1.2](https://developer.apple.com/app-store/review/guidelines/#user-generated-content) | A filter, reporting with a timely response, blocking, published contact details | Built. The contact address is missing |
| Apple 5.1.1 | Privacy policy inside the app, account deletion in the app | Built |
| [Apple age rating](https://developer.apple.com/news?id=tlur8uvi) | Social media answers in App Store Connect, required since September 2026 | To fill in at submission |
| [DSA](https://eur-lex.europa.eu/eli/reg/2022/2065/oj), articles 11 to 18 | Contact points, clear terms, notice and action, a statement of reasons, reporting threats to life | Built, except the contact point. Threats to life are reported by hand |
| DSA, articles 19 and 29 | Extra platform and marketplace duties | Micro and small companies are mostly exempt. A lawyer should confirm |
| GDPR | Access, a copy, correction, deletion, a legal basis for each use | Built. Provider agreements are not signed |
| [Copyright Directive](https://eur-lex.europa.eu/eli/dir/2019/790/oj), article 17 | Fast removal after a proper notice, complaints read by a person | Built. Whether licences are needed is a question for a lawyer |
| US DMCA | A registered agent, a repeat infringer policy | Policy built. The agent is not registered (USD 6, every three years) |

The draft minimum age is 16. The Romanian age of consent for data was not verified.

## Before strangers can sign up

1. An email address that somebody reads every day, and the legal name and postal address, in `docs/legal/details.json`.
2. A lawyer checks the four texts. The [list](legal/README.md#before-strangers-can-sign-up) says what matters most.
3. Somebody opens the queue every day. The texts promise a look within 24 hours. No alert is sent when a report arrives.
4. An admin role on the hosted project for that person's account.

## Checks

- `scripts/verify-safety.mjs` runs reports, notices, decisions, strikes, appeals, the filter, access and deletion against a local database. `playground verify` includes it.
- `frontend/__tests__/safety-screens.test.tsx` and `legal-content.test.ts` cover the app screens and that both clients carry the current texts.
