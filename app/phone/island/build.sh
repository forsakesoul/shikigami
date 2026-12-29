#!/bin/sh
# Builds what draws the Dynamic Island, a widget extension, before `mygo build` puts it into the app.
#   sh app/phone/island/build.sh simulator|device
set -eu
cd "$(dirname "$0")"
case "${1:-}" in
  simulator) sdk=iphonesimulator platform=iPhoneSimulator target=arm64-apple-ios17.0-simulator ;;
  device) sdk=iphoneos platform=iPhoneOS target=arm64-apple-ios17.0 ;;
  *) echo "usage: build.sh simulator|device" >&2; exit 2 ;;
esac
out=../build/Island.appex
rm -rf "$out"
mkdir -p "$out"
xcrun --sdk "$sdk" swiftc -O -parse-as-library -application-extension -module-name Island -target "$target" \
  -Xlinker -e -Xlinker _NSExtensionMain -o "$out/Island" ios/Waiting.swift widget/Widget.swift
cp widget/Info.plist widget/fox.png "$out/"
# The same as the app's, or App Store Connect refuses it. testflight.sh sets the number of the build.
version=$(plutil -extract version raw -o - ../mygo.json)
plutil -replace CFBundleShortVersionString -string "$version" "$out/Info.plist"
plutil -replace CFBundleVersion -string "$version" "$out/Info.plist"
plutil -insert CFBundleSupportedPlatforms -json "[\"$platform\"]" "$out/Info.plist"
plutil -insert DTPlatformName -string "$sdk" "$out/Info.plist"
