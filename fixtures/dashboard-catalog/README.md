# Disposable dashboard catalog

The imported migrations create waitlists, invites, and user roles. This
fixture gives the dashboard's `/admin` route a local `public.beats` table
using the fields it reads. Fixed IDs and dates keep the submission, approval,
genre filter, and JSON export checks repeatable. Media addresses are null.

## Start an isolated stack

From the repository root, activate the [pinned client toolchain](../../docs/engineering-workflow.md#pinned-client-toolchain)
and confirm `docker info` reports a running Linux engine. Docker Desktop
29.9.3 was verified on the issue #4 host. The stack needs free Supabase local
ports, including 54321–54324. If another stack uses them, choose unused ports
in the generated config and use its reported URLs below.

```powershell
docker info --format '{{.ServerVersion}} {{.OSType}}'
$catalogRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('beathub-catalog-' + [guid]::NewGuid().ToString('N').Substring(0,8))
New-Item -ItemType Directory $catalogRoot | Out-Null
supabase.cmd init --workdir $catalogRoot --agent no
$migrations = Join-Path $catalogRoot 'supabase/migrations'
New-Item -ItemType Directory $migrations | Out-Null
Copy-Item apps/web-dashboard/supabase/migrations/*.sql $migrations
Copy-Item fixtures/dashboard-catalog/00-local-prerequisites.sql (Join-Path $migrations '20260628000000_local_prerequisites.sql')
Copy-Item fixtures/dashboard-catalog/catalog.sql (Join-Path $migrations '20260629000000_fixture_catalog.sql')
supabase.cmd start --workdir $catalogRoot
```

Keep `$catalogRoot` for teardown. The fresh project ID comes from the scratch
directory name. The local-only prerequisite supplies the hosted helper that
the imported hardening migration revokes when the helper is absent. The
catalog fixture grants the authenticated role permission to call the private
role-check function used by the imported policies. Catalog rows require an
admin role and the dashboard can update only their status.

## Exercise the dashboard

1. Open the **local** Studio URL printed by start. In Authentication → Users,
   create an email/password user with email confirmation enabled via Studio's
   auto-confirm option. Use a disposable email such as
   `catalog-admin@example.test` and a unique throwaway password.
2. In local Studio's SQL editor, assign the role using that local user's ID.

   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'admin' from auth.users where email = 'catalog-admin@example.test'
   on conflict (user_id, role) do nothing;
   ```

3. In a PowerShell session with the toolchain active, use the local API URL and
   publishable key printed by start. Use a private browser window to isolate
   the local session.

   ```powershell
   Set-Location apps/web-dashboard
   $env:VITE_SUPABASE_URL = 'http://127.0.0.1:54321'
   $env:VITE_SUPABASE_PUBLISHABLE_KEY = 'replace_with_local_publishable_key'
   bun run dev --host 127.0.0.1
   ```

4. Open `/admin` and sign in. **Beat submissions** should list three rows.
   **Approved beats** and the JSON export should initially contain Copper
   Steps only. Approve Paper Lantern and check that it appears in the export
   after a page reload. Filter for R&B in submissions to find Quiet Static.
   Set Paper Lantern back to pending to restore the starting state.

Stop the dashboard and run `supabase.cmd stop --workdir $catalogRoot --no-backup`
to discard this stack's data. Remove the scratch folder once finished. A new
scratch project restores the original rows.

## Verification

The worker applied the three unchanged waitlist migrations and both fixture SQL
files with `psql -v ON_ERROR_STOP=1` in a network-isolated Postgres 16 container
with stubbed Supabase roles and `auth.uid()`. The check read all three beats
as admin, updated a pending beat and verified two approvals, queried all three
waitlist/invite tables, denied anonymous SELECT, and returned zero visible or
updatable rows for an authenticated non-admin. The fixture leaves the product
migration directory untouched.

The pinned CLI initialized the scratch config successfully. Full local
Supabase startup and the browser walkthrough remain integration checks.
