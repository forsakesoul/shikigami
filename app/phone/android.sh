#!/bin/sh
# Builds the Android app, signs it, and with --publish adds the apk and its checksum to the newest release of the Mac app.
#   ANDROID_KEYSTORE=… ANDROID_KEY_ALIAS=… ANDROID_KEYSTORE_PASSWORD=… sh app/phone/android.sh [--publish]
# --publish builds what that release was made from; without it, the commit that is checked out. The version is the
# release's. APK=… signs one that was built like this on another computer: then only the SDK's build tools and Java are
# needed here, and the key does not have to leave this one.
# Android updates an app only with one of the same key. Whoever has another one installed must remove it first.
set -eu
: "${ANDROID_KEYSTORE:?the file with the key}" "${ANDROID_KEY_ALIAS:?}" "${ANDROID_KEYSTORE_PASSWORD:?}"
export ANDROID_KEYSTORE_PASSWORD
[ -f "$ANDROID_KEYSTORE" ] || { echo "no such file: $ANDROID_KEYSTORE" >&2; exit 1; }
case "$ANDROID_KEYSTORE" in /*) ;; *) ANDROID_KEYSTORE=$PWD/$ANDROID_KEYSTORE ;; esac
apk=${APK:-}
case "$apk" in '' | /*) ;; *) apk=$PWD/$apk ;; esac
repo=leeguooooo/shikigami
publish=${1:-}
sdk=${ANDROID_HOME:-$HOME/Library/Android/sdk}
tools=$(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 2>/dev/null | sort -V | tail -1)
[ -x "$tools/apksigner" ] || { echo "no build tools of Android in $sdk" >&2; exit 1; }
cd "$(dirname "$0")/../.."
git fetch -q --tags origin main
tag=$(git tag -l 'app-v*' --sort=-v:refname | head -1)
version=${tag#app-v}
name=shikigami-$version-android-arm64.apk
from=HEAD
if [ "$publish" = --publish ]; then
  from=$tag
  git cat-file -e "$tag:app/phone/island/android" 2>/dev/null || { echo "$tag has no Android app yet" >&2; exit 1; }
  # The checksum goes up last: with it, the release is complete.
  if gh release view "$tag" -R "$repo" --json assets -q '.assets[].name' | grep -qx "$name.sha256"; then
    echo "$name is out already" >&2
    exit 1
  fi
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [ -z "$apk" ]; then
  git archive "$from" app | tar x -C "$work"
  (cd "$work/app/phone" && go tool mygo build -platform android/arm64 -version "$version")
  apk=$work/app/phone/build/android/shikigami-$version.apk
fi
"$tools/aapt2" dump badging "$apk" >"$work/about"
grep -q "^package: name='com.leeguooooo.shikigami.phone' .*versionName='$version'" "$work/about" || { echo "not version $version of the app: $apk" >&2; exit 1; }

# What mygo signed with the debug key of this computer is signed anew.
"$tools/apksigner" sign --ks "$ANDROID_KEYSTORE" --ks-key-alias "$ANDROID_KEY_ALIAS" --ks-pass env:ANDROID_KEYSTORE_PASSWORD \
  --v4-signing-enabled false --out "$work/$name" "$apk"
"$tools/zipalign" -c -P 16 4 "$work/$name"
signer() { "$tools/apksigner" verify --print-certs "$1" >"$work/certs" && sed -n 's/.*certificate SHA-256 digest: //p' "$work/certs"; }
key=$(signer "$work/$name")
[ -n "$key" ] || { echo "not signed: $name" >&2; exit 1; }
! grep -q 'CN=Android Debug' "$work/certs" || { echo "that is a debug key" >&2; exit 1; }
out=$PWD/app/phone/build/release
mkdir -p "$out"
mv "$work/$name" "$out/"
(cd "$out" && shasum -a 256 "$name" >"$name.sha256" && cat "$name.sha256")
echo "signed with $key"
if [ "$publish" != --publish ]; then
  echo "Not published. It is in $out"
  exit 0
fi
# The key of the one before, or nobody could update.
before=$(gh api "repos/$repo/releases?per_page=100" -q "[.[] | select(.draft | not) | select(.tag_name != \"$tag\") | .assets[] | select(.name | endswith(\"-android-arm64.apk\")) | .browser_download_url][0] // empty")
if [ -n "$before" ]; then
  curl -fsSL -o "$work/before.apk" "$before"
  [ "$(signer "$work/before.apk")" = "$key" ] || { echo "$before has another key" >&2; exit 1; }
fi
for f in "$out/$name" "$out/$name.sha256"; do
  for try in 1 2 3 4 5; do
    gh release upload "$tag" "$f" -R "$repo" --clobber && break
    [ "$try" -lt 5 ] || { echo "could not upload $f" >&2; exit 1; }
    sleep 30
  done
done
echo "added to https://github.com/$repo/releases/tag/$tag"
