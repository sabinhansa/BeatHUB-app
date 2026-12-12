# BeatHUB resource plan

Read before daily allocation and at the start of each milestone. The live dashboard and private local report provide observed budgets, estimated task capacity, and reset windows.

- Reserve 15% of each independently tracked five-hour and weekly window for coordination, review, integration, and recovery. Apply a separate, configurable 30% margin to predicted task consumption before admission.
- The bounded fixture smoke test confirmed two concurrent implementation starts and a later QA start through the quota gate. Retain the reserve and estimates until there is enough comparable history to calibrate individual roles.
- The approved bounded live probe verified a stopped worker and a replacement from its committed checkpoint. Use one-shot supervised submissions with fresh telemetry and explicit approval. Keep unattended scheduling disabled.
- When one provider is exhausted or unobservable beyond the wait threshold, plan on adaptive failover (disabled until approved). It keeps a 25% reserve on the surviving provider, runs one worker, covers only opted-in low and standard routes, and leaves security, schema and authentication work for the primary provider. Management roles may spend the coordination reserve down to 5% so a successor can always start. [Decision](../DECISIONS.md)
- Start with at most two workers. Use the existing [model routing policy](../MODEL_ROUTING.md). The default QA route is Codex Sol at medium effort, with the same escalation discipline as backend work.
- Prioritize the reproducible prototype baseline once the infrastructure stack is canonical. Plan Codex Sol medium for tooling and data boundaries, Claude Sonnet medium for app integration, then Codex Luna low for independent QA. Obtain explicit dispatch approval and let Resource Control refresh both subscriptions before committing capacity. Milestone issue
- Account changes are estimates and may include other activity. Store paired measurements locally. Treat unchanged utilization as below reporting resolution. After three comparable single-route intervals, use the upper quartile of positive samples by role, model, effort and window as a floor above the configured baseline when warranted. Missing, stale, and elapsed windows leave capacity unverified.

The controller refreshes a publishable local copy daily and on significant changes. Review its recommendations and commit relevant adjustments here through a PR. Account usage, exact reset timestamps, and session data stay in local state. [Controller runbook](../../tools/engineering_control/README.md)
