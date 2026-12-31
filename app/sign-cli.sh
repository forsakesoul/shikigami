#!/bin/sh
# Signs the command line of a release with the certificate of the app, so that macOS keeps what the user allowed it over
# updates. By hand on the Mac that has the key, right after the release is out: no key leaves the login keychain.
#   sh app/sign-cli.sh v0.95.0             signs and tries it, and uploads nothing
#   sh app/sign-cli.sh --publish v0.95.0   adds shikigami-darwin-<arch>-signed.tar.gz with its checksum to the release
# install.sh prefers these and takes the usual ones where they are missing. One that is there is left as it is.
set -eu
repo=leeguooooo/shikigami
here=$(cd "$(dirname "$0")" && pwd)
publish=
[ "${1:-}" != --publish ] || { publish=1; shift; }
tag=${1:-}
echo "$tag" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$' && [ $# = 1 ] || { echo "usage: sh app/sign-cli.sh [--publish] v1.2.3" >&2; exit 2; }
identity=$(sed -n 's/.* -sign "\([^"]*\)".*/\1/p' "$here/release.sh")
[ -n "$identity" ] || { echo "release.sh names no certificate" >&2; exit 1; }
team=$(echo "$identity" | sed -n 's/.*(\([A-Z0-9]*\))$/\1/p')
# name and checksum of each file of the release
files() { gh release view "$tag" -R "$repo" --json assets -q '.assets[] | .name + " " + (.digest // "")'; }
there=$(files)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
set --
for arch in arm64 x64; do
  file=shikigami-darwin-$arch.tar.gz
  signed=shikigami-darwin-$arch-signed.tar.gz
  if echo "$there" | grep -q "^$signed " && echo "$there" | grep -q "^$signed.sha256 "; then
    echo "$signed is there already"
    continue
  fi
  dir=$work/$arch
  mkdir "$dir"
  gh release download "$tag" -R "$repo" -D "$dir" -p "$file" -p "$file.sha256"
  [ "$(awk 'NR==1{print $1}' "$dir/$file.sha256")" = "$(shasum -a 256 "$dir/$file" | awk '{print $1}')" ] || { echo "the checksum of $file is wrong" >&2; exit 1; }
  tar xzf "$dir/$file" -C "$dir" shikigami
  program=$dir/shikigami
  [ -f "$program" ] && [ ! -L "$program" ] || { echo "$file has no program" >&2; exit 1; }
  want=$arch
  [ "$arch" = arm64 ] || want=x86_64
  [ "$(lipo -archs "$program")" = "$want" ] || { echo "$file is not for $want" >&2; exit 1; }
  # The same name as the one inside the app, so that either can take the place of the other.
  codesign --force --timestamp --options runtime --entitlements "$here/cli.entitlements.plist" -i "shikigami-$arch" -s "$identity" "$program"
  codesign --verify --strict -R="identifier \"shikigami-$arch\" and anchor apple generic and certificate leaf[subject.OU] = \"$team\"" "$program"
  codesign -d --entitlements - "$program" 2>/dev/null | grep -q allow-jit || { echo "$file lost its entitlements" >&2; exit 1; }
  case "$(uname -m)-$arch" in
  x86_64-arm64) echo "shikigami-arm64 does not run on this Mac, and is not published untried" >&2; exit 1 ;;
  esac
  [ "$("$program" --version)" = "shikigami ${tag#v}" ] || { echo "$file is not $tag" >&2; exit 1; }
  sh "$here/cli.sh" --try "$program"
  COPYFILE_DISABLE=1 tar czf "$work/$signed" -C "$dir" shikigami
  (cd "$work" && shasum -a 256 "$signed" >"$signed.sha256")
  set -- "$@" "$work/$signed" "$work/$signed.sha256"
done
[ $# -gt 0 ] || exit 0
if [ -z "$publish" ]; then
  echo "Signed and tried. Nothing was uploaded: that takes --publish."
  exit 0
fi
for f in "$@"; do
  for try in 1 2 3; do
    gh release upload "$tag" "$f" -R "$repo" --clobber && break
    [ "$try" -lt 3 ] || { echo "could not upload ${f##*/}; run this again" >&2; exit 1; }
    sleep "${PAUSE:-20}"
  done
done
there=$(files)
for f in "$@"; do
  echo "$there" | grep -qxF "${f##*/} sha256:$(shasum -a 256 "$f" | awk '{print $1}')" || { echo "${f##*/} did not arrive as it was sent" >&2; exit 1; }
done
echo "$tag has its signed command line"
