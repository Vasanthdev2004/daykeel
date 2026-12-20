# Daykeel on Android and iOS

The two native targets package the same React workspace, charts and decision engine as the browser. The client uses local assets and native provider adapters. No Next.js server runs inside the app. The Android origin is `https://localhost` and the iOS origin is `capacitor://localhost`.

## Set up

Use Node 24 and npm. Run these commands from the repository root on a clean checkout.

```sh
npm ci
npm --prefix mobile ci
npm run build:mobile
npm --prefix mobile run sync
```

The first build generates `mobile/www`. Sync validates the bundle, copies notices and recovery information and updates both native projects. The Android and iOS build scripts below rebuild the web assets and sync their respective targets. Run `npm --prefix mobile run icons` after changing the shared app artwork.

## Android

Set `JAVA_HOME` to a JDK 21 installation and `ANDROID_HOME` to an Android SDK with platform 36, build tools 35.0.0 and 36.0.0, and platform tools. Use an Android 7.0 or newer device with Android System WebView 112 or later.

```sh
npm run build:android
```

The debug-signed APK is at `mobile/android/app/build/outputs/apk/debug/app-debug.apk`. Verify it with `apksigner verify --verbose` from the Android SDK. To inspect the generated project in Android Studio, run `npm --prefix mobile run android`. Release signing requires a separate signing key. Keep it outside the repository.

## iPhone and iPad

Use macOS with Xcode 26 or newer, Swift Package Manager and an installed iOS Simulator runtime. The app deployment target is iOS 16.4.

```sh
npm run build:ios
```

This builds the unsigned simulator app at `mobile/build/ios/Build/Products/Debug-iphonesimulator/App.app`. To open Xcode, run `npm --prefix mobile run ios`. Select the App scheme and a simulator, then run. For a physical device or archive, set the Apple development team and a bundle identifier available to that team. App Store release also requires a distribution profile and review of privacy declarations.

### Prepare an iPhone and iPad build for signing

Run the **iOS device archive** workflow under GitHub Actions, or run `npm run build:ios:device` on a Mac after installing the dependencies above. This uses the Release configuration and the iPhoneOS SDK, checks the ARM64 executable, and saves `mobile/build/ios-device/Daykeel-iOS-Device-unsigned.xcarchive.zip`. Download the archive artifact before it expires. The workflow also builds the same configuration separately for Simulator and captures an iPhone and iPad launch.

The unsigned archive cannot be installed directly. For TestFlight, open the same revision in Xcode after syncing the web assets, select your Apple Developer team under **Signing & Capabilities** and confirm the team owns the bundle identifier. Set an unused build number, archive for a generic iOS device with signing enabled, then validate and distribute through App Store Connect. See [Apple’s distribution guide](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases). Keep signing credentials out of Git.

## Connect to your desktop

Follow the [pairing instructions](../README.md#use-the-desktop-from-your-phone) on a private network. On the phone, open **+ → Connect to desktop** or scan the computer’s QR code. Compare the six digits before approving the request on the computer. Choose **Desktop** in the composer to check the connected provider and disconnect. The phone uses the selected desktop model for this session, including an existing computer sign-in. Usage counts against that model’s allowance.

The native `WhatIfLink` bridge sends only the six pairing, sync, write, generation, rates and disconnect operations to the verified desktop. It validates a private numeric IPv4 endpoint and the pinned TLS certificate on each connection. The [session](../src/lib/companion.ts) holds the connection token and desktop ledger in memory. The desktop stores confirmed edits. An abrupt disconnect can leave the latest phone change unconfirmed, so check the computer before repeating it.

For a smoke test, pair with a disposable Studio sample. Change the payment date on the phone, confirm the new date on the computer, change it back there and wait for the phone to update. Ask a sample question, compare the saved layout, then stop sharing and verify the phone’s standalone ledger. The desktop must already have a working provider for live generation.

## Device data and verification

- **Today → Snap & Plan** accepts a camera photo or a chosen image. **Try sample receipt** runs the same on-device recognition and should show $249.95. Review the result, check affordability and approve the basket to see it in **Financial replay**. Android camera captures use the app-specific Pictures directory. Temporary captures are cleaned up on the next cold start.
- In standalone mode each installation has its own ledger. **Settings → Data and privacy → Set up vault** protects local workspaces and new workspace backups with a password. With the vault off, both are plain text. Transfer decisions and scorecards using **Backup and restore**. Exporting opens the OS share sheet. The app clears the temporary export folder on its next cold start.
- **Connect AI** configures an API provider on this device. Android encrypts saved credentials with an Android Keystore key. iOS uses Keychain. The mobile bundle never runs desktop CLI processes. The native adapters allow requests to supported HTTPS endpoints and refuse redirects.
- With no key, open Studio, move the invoice to March 19 and check the March 12 shortfall. Apply the €1,000 split and check the $800 low balance. Android Back dismisses the keyboard, a menu or an open panel before minimizing the workspace.
- To test native networking without an AI key, import a fictional CSV with a foreign transaction lacking a rate into Personal. Confirm the rate warning, then select **Assumptions → Fetch rates**. This sends only currency codes and dates to Frankfurter.

Daykeel keeps the original app identifier `app.whatif.studio`, the `whatif://pair` link scheme and the existing storage keys. To preserve saved decisions and credentials, install updates over the existing app using the same signing identity.

The adaptive icon and tablet settings follow `apps/mobile/app.config.ts` at `0cf50e1`. The mark comes from [the project icon](../src/app/icon.svg). See [source notices](../README.md#sources) and [LICENSE.shell](../third-party/LICENSE.shell).
