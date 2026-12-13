# Prototype environment

## Frozen installs on Windows

Launch PowerShell from the repository root. The default Windows PowerShell policy
on the issue #4 host blocks the activation script and npm PowerShell shims. Use
a process-scoped policy for the activation script if needed and call the
`.cmd` shims explicitly. Activation uses the pinned toolchain only in that shell.

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1
node --version
corepack.cmd --version
corepack.cmd yarn --version
bun --version
supabase.cmd --version

Push-Location frontend
corepack.cmd yarn install --frozen-lockfile
Pop-Location

Push-Location apps/web-dashboard
bun install --frozen-lockfile
Pop-Location
```

The issue #4 worker observed Node **22.23.5**, Corepack **0.36.0**, Yarn
Classic **1.22.22**, Bun **1.4.5**, and Supabase CLI **3.4.0**. Both frozen
installs exited 0 using `frontend/yarn.lock` and `apps/web-dashboard/bun.lock`.
Yarn emitted existing resolution and peer-dependency warnings. The mobile
preinstall script calls Node explicitly so Windows runs the dependency guard
without opening the registered JavaScript file handler.

## Environment variables

| Runtime | Variables | Scope |
| --- | --- | --- |
| Expo mobile | `EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW` | Optional, defaults off. Set to `true` to show mock admin and producer previews. The active repository is the local mock and needs no Supabase settings. |
| Dashboard Vite client | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Public browser configuration. Use the disposable stack URL and publishable key to exercise the catalog fixture. |
| Dashboard server | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Public values supplied in the server process for SSR fallback and auth middleware. |
| Dashboard privileged server client | `SUPABASE_SERVICE_ROLE_KEY` | Server-only secret, required when the privileged client is used. Leave it unset for catalog fixture checks. |
| FastAPI | `MONGO_URL`, `DB_NAME` | Server-only settings, read from the process or `backend/.env`. The supplied loopback example has no Mongo credentials. |

Use the tracked `.env.example` files in each app as templates. Keep real values
in ignored local files or the server environment. Expo's `EXPO_PUBLIC_*` and
Vite's `VITE_*` values ship to clients and must contain only public data.

For a dashboard server entry point that uses Supabase, configure these in its
process environment. Supply the third setting only for the privileged client.

```dotenv
SUPABASE_URL=https://replace_with_project_ref.supabase.co
SUPABASE_PUBLISHABLE_KEY=replace_with_publishable_key
SUPABASE_SERVICE_ROLE_KEY=replace_with_server_only_service_role_key
```

## Optional FastAPI and MongoDB smoke check

Run from the repository root with Python 3.12 (verified with 3.12.10).
`requirements-health.txt` pins the direct imports and Uvicorn for this scaffold.
The full prototype requirements list also includes integrations unrelated to the
status API.

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-health.txt
docker info --format '{{.ServerVersion}} {{.OSType}}'
docker run --rm -d --name beathub-issue4-mongo -p 127.0.0.1:27018:27017 mongo:7.0
docker exec beathub-issue4-mongo mongosh --quiet --eval 'db.adminCommand({ ping: 1 })'
$env:MONGO_URL = 'mongodb://127.0.0.1:27018'
$env:DB_NAME = 'beathub_issue4_health'
$env:PYTHON_DOTENV_DISABLED = '1'
backend/.venv/Scripts/python.exe -m uvicorn server:app --app-dir backend --host 127.0.0.1 --port 8011
```

Wait for Mongo's ping to return `ok: 1` and Uvicorn to start. Run these requests
from a second shell.

```powershell
$base = 'http://127.0.0.1:8011/api'
Invoke-RestMethod "$base/"
Invoke-RestMethod "$base/status" -Method Post -ContentType 'application/json' -Body '{"client_name":"issue-4-smoke"}'
Invoke-RestMethod "$base/status"
```

`GET /api/` returns `{"message":"Hello World"}` and checks HTTP startup.
`POST /api/status` writes a status row and `GET /api/status` should return that
row, confirming MongoDB connectivity. Stop Uvicorn with Ctrl+C and run
`docker stop beathub-issue4-mongo` to discard the container and its data.

The worker verified all three requests against Uvicorn 0.25.0 and MongoDB
7.0.48, matching the saved row by ID and client name. MongoDB stores
timestamps at millisecond precision.
