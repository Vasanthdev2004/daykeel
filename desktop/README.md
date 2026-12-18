# Daykeel desktop

The desktop app runs the production decision workspace in a sandboxed Electron window. It bundles the runtime, the Next server and the public assets. It can open saved plans, calculate forecasts and import local files without a network connection. Generating a layout needs a provider. The app can use a local Codex or Claude login if its CLI is installed and visible to this user. On macOS the launcher also checks common Homebrew and per-user installation paths.

## Upgrading from What If

Quit the previous app, then open Daykeel under the same operating system account. Daykeel uses the existing profile in `%APPDATA%\What If` on Windows or `~/Library/Application Support/What If` on macOS. Leave this folder in place. It contains your saved workspace, browser session, provider settings and local server address. Both versions use the same single-instance lock. If the previous version is running, opening Daykeel brings that window forward.

## Connect one phone

1. Run the desktop app and the native phone app on the same trusted local network. Keep the desktop awake. In the desktop provider settings, choose the provider and model the phone should use. For an existing ChatGPT login, choose the signed-in Codex CLI.
2. On the desktop, open **Settings → Devices**, choose the computer’s private IPv4 address for that network, and press **Connect phone**. If prompted, allow incoming connections on your private network only. Each invitation lasts three minutes.
3. Scan the QR code with the phone camera or paste the one-time link into **Settings → Devices** on the phone. Treat the link as private. Match the six-digit code on both screens and choose **Allow** on the desktop within 55 seconds. Deny an unexpected request or a mismatched code.
4. Changes made on either device sync to the desktop workspace. If both devices edit at once, review the latest desktop state and retry any rejected edit. To end the connection, use **Stop sharing** on the computer or **Disconnect** on the phone. The phone returns to its separate local data.

An approved phone can read and edit **every desktop workspace** and use the selected model’s allowance. A model request runs through the desktop provider session. Keys and CLI sign-in credentials stay on the computer. The phone cannot manage providers. The desktop only listens on the selected local address while sharing, using a fresh certificate whose fingerprint is pinned by the invitation. Closing or reloading the desktop ends the session. An inactive connection expires after ten minutes without a phone request or an active stream. Every session ends within 24 hours. Create another invitation to reconnect.

## Build on the target platform

From the repository root, use Node 24 and npm. Build on the same operating system and CPU architecture as the target so that the standalone server includes compatible native modules.

```sh
npm ci
npm --prefix desktop ci
npm run build:desktop
```

For Windows x64, run the following from the same directory.

```sh
npm --prefix desktop run package:win
npm --prefix desktop run smoke
```

Open `desktop/release/Daykeel-Windows-x64.exe`. This portable build extracts its runtime on startup. Its profile stays in the user's application data directory. An unsigned local build may show a Windows publisher warning.

On a Mac, the following builds a disk image for the current Mac's architecture. Use separate Apple Silicon and Intel builds for the two architectures.

```sh
npm --prefix desktop run package:mac
```

Open `Daykeel-macOS-arm64.dmg` or `Daykeel-macOS-x64.dmg` in `desktop/release/`, copy **Daykeel** to **Applications** and run `npm --prefix desktop run smoke` from the repository root for a separate verification build. Distribution outside local testing requires your signing identity and macOS notarization. The scripts do not publish or upload any releases.

For an unpackaged desktop run, use `npm --prefix desktop start` after the root standalone build. Run `npm --prefix desktop test` to exercise the occupied-port guard and an isolated two-launch check against the unpackaged build.

## Storage and verification

- The browser, disconnected mobile and desktop clients have separate local data. Use **Settings → Data and privacy → Backup and restore** to move a ledger. Check the destination before restoring since restoring replaces existing workspaces. Sign-ins and provider keys are separate.
- The desktop profile uses a saved loopback port to preserve the exact local storage origin. If that port is in use, the app stops. Close the conflicting application and try again without editing the saved port.
- A dedicated utility process signals that it bound the port. The app then verifies the protected endpoint and injects a fresh launch token only into requests to the local workspace. API requests from an ordinary browser fail. Approved CLI help and ChatGPT authentication links open in the system browser. Environment files, private keys and the development profile are excluded from staging.
- The smoke test builds a disposable app under `desktop/verification/` with the same Electron fuses and a separate self-check entry. The release archive excludes this entry and the pairing test harnesses. Two hidden launches in a temporary profile check the sample page, origin persistence, denied popups, renderer isolation, bundled TLS support, API access control and local generation request validation. The test checks the local Codex sign-in status without generating a layout or changing credentials. A successful run saves a window capture in `desktop/smoke-output/`.
- `npm --prefix desktop run test:pairing` checks invitation expiration, approval, authentication, write conflicts, streaming and revocation on loopback. Set `WHAT_IF_TEST_LINK=1` for that command after staging the desktop to also test a synthetic phone edit with the Electron renderer in a temporary profile. That fixture blocks provider calls.
- To opt in to one real Codex request, set `WHAT_IF_LIVE_DESKTOP=1` only for the smoke test process. It submits the fictional Studio purchase through the app composer, checks the resulting dashboard again after restart and records a screenshot and stream timings in `desktop/smoke-output/`. The test logs no credentials or raw response text.
- The staged bootstrap uses the installed Next 16 standalone server's `beforeStartLog` hook. Packaging fails if the expected entry point or hook changes. Verify this integration after a Next upgrade.
- The window and request policy adapt T3 Tools Inc. `apps/desktop/src/window/DesktopWindow.ts` and `RemoteRequestHeaders.ts` at `0cf50e1`. See [the MIT notice](../LICENSE.shell) and [workspace source acknowledgements](../README.md#sources). Notices ship in `resources/web/notices` or `Contents/Resources/web/notices`.
