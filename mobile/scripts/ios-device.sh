#!/bin/bash
# Build a physical-device archive without giving the builder signing credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/build/ios-device"
archive="$out/Daykeel.xcarchive"
mkdir -p "$out"

xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' \
  -derivedDataPath "$out/DerivedData" -archivePath "$archive" \
  CODE_SIGNING_ALLOWED=NO archive

app="$archive/Products/Applications/App.app"
plist="$app/Info.plist"
test "$(plutil -extract DTPlatformName raw -o - "$plist")" = iphoneos
test "$(plutil -extract CFBundleIdentifier raw -o - "$plist")" = app.whatif.studio
test "$(plutil -extract CFBundleShortVersionString raw -o - "$plist")" = "$(node -p "require('./package.json').version")"
xcrun lipo "$app/App" -verify_arch arm64
plutil -lint "$app/PrivacyInfo.xcprivacy"
test -s "$app/Assets.car"
test -s "$app/public/index.html"
test -s "$app/public/notices.txt"
test ! -e "$app/embedded.mobileprovision"

ditto -c -k --keepParent "$archive" "$out/Daykeel-iOS-Device-unsigned.xcarchive.zip"
echo "Unsigned iPhone and iPad archive built. Apple signing is still required."
