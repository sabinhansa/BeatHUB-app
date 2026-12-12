# Try BeatHUB on Android

Use the integrated prototype at `b6681e80887a959a95b38ad5237834f9dfff0972` (or a checkout containing it) with **Expo Go for SDK 54**. QA used Expo Go **54.0.8** on Android 16. The app uses local demo fixtures. Playback and recording simulate progress and takes.

## Install and start

From the repository root in PowerShell on the QA host:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
. C:\Users\sabih\orca\toolchains\issue-4\activate.ps1
Set-Location frontend
corepack yarn install --frozen-lockfile
$env:EXPO_NO_DOTENV = '1'
$env:EXPO_OFFLINE = '1'
corepack yarn start --go --lan --port 8097
```

On another host use Node 22.23.5, Corepack 0.36.0 and Yarn Classic 1.22.22. Install the SDK 54-compatible Android build of Expo Go if the installed client targets a different SDK. Connect the Android phone and the computer to the same network, then scan Metro's QR code in Expo Go. The LAN server and status endpoint were verified locally. Scanning from a physical handset remains unverified.

To reproduce the verified emulator setup, start `Medium_Phone_API_36.1` with Expo Go 54.0.8 already installed. Replace the final `start` command above with:

```powershell
corepack yarn start --go --localhost --port 8096 --clear
```

In another PowerShell terminal:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb -s emulator-5554 reverse tcp:8096 tcp:8096
& $adb -s emulator-5554 shell am start -W -n host.exp.exponent/.LauncherActivity -a android.intent.action.VIEW -d exp://127.0.0.1:8096
```

## First taps

1. Wait for the splash. On Welcome, tap **Enter demo** once. A returning session goes straight to its current role.
2. Swipe up in Home. Tap **More**, then **Save source beat** or **Save beat**. Open **Profile → Saved** to see it.
3. In Profile, open **Settings → Producer**, then tap **Add beat** in Studio. Give the draft a title and tap **Save beat draft**.
4. To show **Beta Review** at the bottom of Studio, set `$env:EXPO_PUBLIC_ENABLE_ADMIN_PREVIEW = 'true'` before starting Metro and relaunch the project.

See the walkthrough and evidence for the UX gates and device limits.
