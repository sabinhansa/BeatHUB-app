# Multi-user playground

The playground starts real Supabase Auth, Postgres, PostgREST, private Storage and a trusted ingest worker in disposable Docker containers. Use fictional accounts and synthetic data throughout. The owner signs through the same email OTP flow and has the dashboard admin grant in the local database. The revoked fixture has an Auth user and a revoked invite. The never-invited control has no account or invite.

## Start and sign in

Use Docker's Linux engine and the [pinned toolchain](engineering-workflow.md#pinned-client-toolchain). From the repository root in PowerShell, install the dashboard dependencies once per checkout and start the playground.

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1
Push-Location apps/web-dashboard
bun install --frozen-lockfile
Pop-Location
& apps/web-dashboard/scripts/playground.ps1 up --testers 6
```

From `apps/web-dashboard`, the equivalent package command is `bun run playground up --testers 6`. The count defaults to six and accepts 2–100 admitted testers plus the three control identities. The first two testers are `paper_kick@example.com` (producer) and `velvet_meter@example.com` (artist). Use the printed list to assign a distinct address to each tester and reserve the owner address for the operator. Posts have synthetic ten-second audio previews, PNG artwork and seeded likes and saves.

When the app presents the OTP form, request a code for the assigned address. In a private, unrecorded terminal on the host, run the following helper with the tester's handle or email. It reads the newest recent code for that address from Mailpit. Enter the code on the requesting device. Codes expire after ten minutes and can be used once. If a code has been used or has expired, request a fresh one in the app. Keep codes out of shared chat, tickets, terminal recordings and test output.

```powershell
& apps/web-dashboard/scripts/playground.ps1 code paper_kick
```

## Connect two or more devices

1. Put the host and phones on the same trusted LAN. Pick the API address for the host's active Wi-Fi or Ethernet interface from the printed LAN list. Use `http://10.0.2.2:54721` for an Android emulator running on the host, or `http://127.0.0.1:54721` for a client running directly on the host.
2. Configure the host firewall before sharing access. Docker publishes the API on TCP 54721, PostgreSQL on 54722 and Mailpit on 54724. Allow only the test devices to reach 54721 and the Metro port, typically 8081. Block inbound access to 54722 and 54724 on non-loopback interfaces. Confirm the block from a second device. Studio is disabled. Use a host on an isolated network with these access controls, since Mailpit accepts localhost reads without operator authentication. [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/)
3. Set the printed variables in `frontend/.env.local` and restart Metro. For example, set the following values with the actual LAN address and printed publishable key. Devices sharing one Metro bundle share the configured API URL, so choose a LAN address for a mixed phone and emulator session if both can reach it. If the device requires TLS, configure the app to use the trusted HTTPS origin for the API. [Expo environment variables](https://docs.expo.dev/guides/environment-variables/)

   ```dotenv
   EXPO_PUBLIC_BEATHUB_DATA_SOURCE=live
   EXPO_PUBLIC_SUPABASE_URL=http://192.168.1.10:54721
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<local publishable key printed by up>
   EXPO_PUBLIC_BEATHUB_INGEST_URL=http://192.168.1.10:54725
   ```

4. From `frontend/`, run `corepack yarn install --frozen-lockfile` if needed, then `corepack yarn expo start --lan`. Open the Metro QR on each compatible client or development build. Check that each device reaches Metro and the API, signs in with its own address and plays the same beat preview. [Expo CLI](https://docs.expo.dev/more/expo-cli/)

## Sign in on a device and use the live feed

The app signs in with the email OTP and reads the live feed. Fixture mode (the default, with `EXPO_PUBLIC_BEATHUB_DATA_SOURCE` unset or `fixture`) is unchanged and needs none of this. These steps are the exact operator order for two devices. Run them from the repository root in PowerShell with the [pinned toolchain](engineering-workflow.md#pinned-client-toolchain) active.

1. **Start the stack.** Run `& apps/web-dashboard/scripts/playground.ps1 up --testers 6` (Docker's Linux engine must be running; see the preflight in [Start and sign in](#start-and-sign-in)). Keep the printed `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and the `LAN API` origin for the host's active network.
2. **Point the app at it.** Create `frontend/.env.local` (untracked) with the three variables from [Connect two or more devices](#connect-two-or-more-devices), using the `LAN API` origin for phones. An Android emulator can use `http://10.0.2.2:54721` and a client on the host `http://127.0.0.1:54721`. Devices that share one Metro bundle share one API URL, so use the LAN origin when a phone and an emulator run together. Never commit this file.
3. **Start Metro.** From `frontend/`, run `corepack yarn expo start --lan --clear` (the `--clear` makes Metro pick up the changed variables). Scan the QR on each device, or press `a` to open the Android emulator.
4. **Sign in on device 1.** Welcome shows one **Sign in** button. Open it, type `paper_kick@example.com` (a seeded producer) and tap **Send code**.
5. **Read the code on the host.** In a private, interactive terminal on the host run `& apps/web-dashboard/scripts/playground.ps1 code paper_kick`. It prints the six digits from Mailpit. Type them on the device and tap **Verify**. The app opens Studio for a producer or Home for an artist. Do not paste the code into chat, tickets or recordings. A code works once and expires after ten minutes. **Resend** unlocks after 60 seconds.
6. **Sign in on device 2** the same way as `velvet_meter@example.com` (code from `... code velvet_meter`). Use any further seeded address from the printed list for more devices. An address that is not in the list shows `This email isn't invited yet.`
7. **Check the two devices.** Home (artist) shows the same seeded beats on both, and the preview plays on the active post. Like and Save from the post hub on one device. The other device keeps its own state; the counts it shows after a refresh include both. Sign out from **Profile > Settings > Sign out** on one device. It returns to Welcome and the other session continues.
8. **Reset between runs.** `playground reset` clears Auth sessions, so sign out on each device, then request fresh codes. A phone that reconnects after a reset shows the revoked or sign-in line and goes back to Sign in.

A first-time admitted tester with no profile row sees a single **Handle, Display name, Role** screen after Verify, then lands on role home. The seeded testers already have profiles. To exercise that screen, add a new invite in the dashboard first.

The app cannot read codes itself and never stores them. The `code` helper needs an interactive terminal. The automated check, `live-playground.integration.test.ts`, reads Mailpit over loopback instead, so run it only on the host:

```powershell
. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1
$env:BEATHUB_PLAYGROUND_URL = "http://127.0.0.1:54721"
$env:BEATHUB_PLAYGROUND_KEY = "<publishable key printed by up>"
Push-Location frontend; corepack yarn jest --runInBand __tests__/live-playground.integration; Pop-Location
Remove-Item Env:BEATHUB_PLAYGROUND_URL, Env:BEATHUB_PLAYGROUND_KEY
```

Without both variables the test is skipped, so `corepack yarn run verify` stays offline. The test signs in `paper_kick` and `velvet_meter` as two clean sessions, checks they see the same beats with their own like and save state, plays a preview and renews a refused ticket once. It restores the like and save state it changes. Wait 60 seconds before running it twice for the same address, since Auth rate-limits codes.

## Verify, reset and stop

| Command | Result |
| --- | --- |
| `playground verify` | Creates `beathub-playground-verify` on API 44731, DB 44732, Mailpit 44734 and ingest 44735, with shadow port 44730 reserved. Exercises independent OTP sessions, identity and RLS, private signed media, reactions, trusted ingest, upload budgets, cleanup, [moderation](sandbox-moderation.md) and the security advisor. Rebuilds the stack, checks for cleared state and compares fingerprints that include fixed reports, a block and a mute. Removes the verification stack when finished. |
| `playground reset` | Rebuilds `beathub-playground` from the tracked migrations and reseeds the same tester count. Clears the database, Auth sessions, Storage objects and Mailpit. Sign out on each device, then request fresh codes. |
| `playground down` | Stops and removes the checkout's named playground containers, volumes, network and working files. |

Use each command with the PowerShell entry or `bun run playground`. The main stack reserves shadow port 54720 and serves [trusted uploads](sandbox-ingest.md) on 54725. Only allow access to 54725 from devices that need upload testing. The verification ports are below the default Windows dynamic TCP range. Run reset or down from the checkout that started the stack. The runner refuses resources that lack its ownership marker or carry another checkout's label. If a process dies mid-command, confirm its PID has exited before removing its checkout-local `apps/web-dashboard/.playground/<project>.lock`, then use `down`. Verify can run while the main playground is up because it uses a separate project and ports.

## Remote testers (opt-in)

Use an authenticated private HTTPS tunnel or VPN that restricts access to the named testers and only forwards the API on 54721. Provide access to Metro separately if using a dev bundle, or point a private development build at the tunnel's API origin. An Expo bundle tunnel leaves the configured Supabase API URL as set in the app. An operator on the playground host retrieves the codes. Keep PostgreSQL, Mailpit, Studio and the reset tools outside the tunnel and confirm a remote client can reach only the intended endpoints. [Expo tunnel behavior](https://docs.expo.dev/more/expo-cli/#tunneling)

## Release checks

The local stack verifies the OTP and invite flow inside Docker. Real email delivery, public reachability and production Auth configuration require a later release check. On one isolated release-like deployment using the intended SMTP, HTTPS and Auth hooks, use two real invited inboxes and one uninvited attempt. Confirm code delivery and expiry, denial of the outsider, device playback and denial of an old session after revocation. Check the intended internet access to the API and verify operator endpoints stay private. Compare the planned production Auth settings with the tested settings before release.
