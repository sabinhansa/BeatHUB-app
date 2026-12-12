# BeatHUB model routing

Before dispatch, weigh technical complexity, architectural impact, security risk, context size, dependencies and expected subscription usage. Use deterministic tools for formatting, linting, builds and routine checks. Choose the lowest-cost verified model and effort that meet the task's requirements.

| Work | Orca agent | Model | Effort |
| --- | --- | --- | --- |
| Docs, boilerplate and straightforward backend tests | `codex` | `gpt-6-luna` | `low` |
| Routine backend changes and refactors | `codex` | `gpt-6.2-sol` | `medium` |
| Database design, security and difficult debugging | `codex` | `gpt-6.2-sol` | `high` |
| Exceptional architecture or reasoning-intensive work | `codex` | `gpt-6.2-astra` | `high` |
| Styling, component touch-ups and frontend docs | `claude` | `claude-haiku-5-5` | `low` |
| Standard frontend work and state management | `claude` | `claude-sonnet-5-5` | `medium` |
| Complex interactions or broad frontend refactors | `claude` | `claude-sonnet-5-5` | `high` |
| Major design-system or difficult UI architecture work | `claude` | `claude-opus-5-5` | `high` |

The signed-in ChatGPT Plus and Claude Pro CLI catalogs listed these IDs on 2026-11-29. Verify the installed catalog and account allowance before using a route with unknown or changed availability. Pass `--model` and `--effort` explicitly and confirm the effective settings as described in the [engineering workflow](engineering-workflow.md).

Cross-provider failover substitutes only these opted-in routes, after separate approval of the alternate. Complex backend and QA routes have no alternate. The alternate also needs verified catalog availability. A worker launched on an alternate keeps its route until it settles.

| Configured route | Alternate |
| --- | --- |
| Backend and QA, low (`gpt-6-luna` `low`) | `claude` `claude-haiku-5-5` `low` |
| Backend and QA, standard (`gpt-6.2-sol` `medium`) | `claude` `claude-sonnet-5-5` `medium` |
| Frontend, low (`claude-haiku-5-5` `low`) | `codex` `gpt-6-luna` `low` |
| Frontend, standard (`claude-sonnet-5-5` `medium`) | `codex` `gpt-6.2-sol` `medium` |

Check `orca account list --json` before dispatch and at escalation points when usage is exposed. Escalate when complexity or failed validation warrants it and the subscription covers the model. Stop and report at subscription limits. Paid API access, purchased credits and other additional charges require approval.
