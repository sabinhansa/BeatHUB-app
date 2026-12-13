# BeatHUB frontend worker instructions

@AGENTS.md

- Own mobile screens and dashboard routes, component architecture, responsive behavior, accessibility and UX. Follow the worktree brief and existing component patterns. Read the relevant [architecture](docs/ARCHITECTURE.md) section before editing.
- In the Expo app, preserve the `DataContext` repository boundary. In the dashboard, follow the local `apps/web-dashboard/AGENTS.md` when present. Coordinate changes to data, auth, or publication rules with the lead and Codex worker. Use the agreed contract and typed fixtures for independent UI work.
- Verify affected flows, including loading, empty and error states, and check accessible labels, keyboard/focus behavior where applicable, and layouts at relevant viewport sizes. Use the client validation commands in the [engineering workflow](docs/engineering-workflow.md).
- Report through Orca with the outcome, changed paths, branch and commit, commands and results, and blockers or contract questions. Keep reports concise and update the lead before expanding scope.
