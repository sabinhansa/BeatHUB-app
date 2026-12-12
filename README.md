# BeatHUB

BeatHUB is a mobile-first beat discovery MVP where artists browse beat previews, save beats, record demos, and later license clean versions from producers.

## Planned Project Structure

```text
apps/mobile          Mobile app source code
apps/web-dashboard   Web dashboard / landing / producer portal
docs                 Product, research, technical, and operations documentation
supabase             Database schema, migrations, seed data, and RLS policies
worker               Audio processing worker for previews/watermarking
```

## Engineering docs

- [Agent instructions](AGENTS.md) and [frontend worker instructions](CLAUDE.md)
- [Architecture](docs/ARCHITECTURE.md) and [decisions](docs/DECISIONS.md)
- [Project state](docs/PROJECT_STATE.md), [tasks](docs/TASKS.md), and [latest handoff](docs/HANDOFF.md)
- [Engineering workflow](docs/engineering-workflow.md) and [model routing](docs/MODEL_ROUTING.md)
- [Product roadmap](docs/management/ROADMAP.md) and [pilot checklist](docs/todo.md)
- [Multi-user playground](docs/playground.md)
- [Sandbox media ingest](docs/sandbox-ingest.md)
- [Sandbox moderation](docs/sandbox-moderation.md)
- [Orca control service and dashboard](tools/engineering_control/README.md), [project management](docs/management/PROJECT_MANAGER.md), and [resource plan](docs/management/RESOURCE_PLAN.md)
