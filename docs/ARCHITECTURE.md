# BeatHUB architecture

BeatHUB is a mobile-first beat discovery MVP. Artists browse previews, save beats and record demos. The dashboard supports beta signup and catalog approval. Licensing is a later product phase.

| Component | Source and boundaries |
| --- | --- |
| Mobile prototype | `frontend/`. Expo, React Native and Expo Router serve artist and producer flows. `AppContext` owns session and UI state. `DataContext` wraps the persistent `MockRepository` for beats, saves, demos and submissions. Auth, playback and recording are simulated. Component references on that branch include `docs/frontend-architecture.md` and `docs/supabase-integration-plan.md`. |
| Web dashboard | `apps/web-dashboard/`. TanStack Start, React and Tailwind serve the landing page, artist and producer waitlists, and admin workflows. Supabase handles data and auth. The dashboard exports approved beats as JSON for manual transfer to mobile. Component references include `apps/web-dashboard/docs/database-schema.md` and `apps/web-dashboard/docs/admin-workflow.md` on that branch. |
| Audio and licensing | The research covers preview and watermark processing. A product worker and licensing flow have yet to be integrated. |
| Engineering control | The Python controller uses local SQLite for quota observation, a GitHub-backed queue, approvals, and durable recovery leases. The Resource Control dashboard runs in dry-run mode. The separate one-shot CLI supports approved supervised submissions and committed-checkpoint replacements. [Controller runbook](../tools/engineering_control/README.md) |

The prototype branches share `b2ea39b` and have no common Git ancestor with `main`. The dashboard branch adds `apps/web-dashboard/` to the shared prototype. See [Project state](PROJECT_STATE.md) for verified source refs and [Decisions](DECISIONS.md) for the proposed integration and catalog boundary.
