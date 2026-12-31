#!/bin/sh
# Puts the newest released shikigami into a folder for the app to bring along: one program for each kind of Mac, and
# its version. What the app does with it is in desk/link/bundled.go. release.sh runs this; CI tries it.
#   sh app/cli.sh <folder>          exit 75: the newest release will not do, so the app waits for the next one
#   sh app/cli.sh --try <program>   runs a signed one as the app will: its version, and the service's first answer
set -eu
repo=leeguooooo/shikigami
here=$(cd "$(dirname "$0")" && pwd)

if [ "$1" = --try ]; then
  program=$2
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  run() { exec env -i HOME="$tmp" SHIKIGAMI_HOME="$tmp/.shikigami" SHIKIGAMI_NO_UPDATE_CHECK=1 PATH=/usr/bin:/bin "$@"; }
  (run "$program" --version)
  mkfifo "$tmp/in"
  # exec, so that this is the program itself and not a shell around it: one left running keeps its disk image busy.
  run "$program" lark oncall app <"$tmp/in" >"$tmp/out" 2>"$tmp/err" &
  pid=$!
  exec 3>"$tmp/in"
  echo '{"id":1,"do":"hello","protocol":1,"people":true,"apps":["lark"]}' >&3
  n=0
  until grep -q '"id":1,"ok"' "$tmp/out" || [ "$n" -ge 60 ]; do sleep 1; n=$((n + 1)); done
  exec 3>&-
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  grep -q '"id":1,"ok"' "$tmp/out" || { echo "the service of $program does not answer" >&2; cat "$tmp/err" >&2; exit 1; }
  echo "the service answers"
  exit 0
fi

out=$1
mkdir -p "$out"
page=$(curl -fsSI "https://github.com/$repo/releases/latest" | tr -d '\r' | awk 'tolower($1)=="location:"{print $2}')
tag=${page##*/}
echo "$tag" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$' || { echo "no release of the command: $page" >&2; exit 1; }
version=${tag#v}
wants=$(sed -n 's/^const Wants = "\(.*\)"$/\1/p' "$here/desk/link/behind.go")
[ -n "$wants" ] || { echo "behind.go says no version" >&2; exit 1; }
if [ "$(printf '%s\n%s\n' "$wants" "$version" | sort -t. -k1,1n -k2,2n -k3,3n | head -1)" != "$wants" ]; then
  echo "the app needs shikigami $wants, and the newest release is $version" >&2
  exit 75
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
for arch in arm64 x64; do
  file=shikigami-darwin-$arch.tar.gz
  for f in "$file" "$file.sha256"; do curl -fsSL --retry 3 "https://github.com/$repo/releases/download/$tag/$f" -o "$work/$f"; done
  [ "$(awk 'NR==1{print $1}' "$work/$file.sha256")" = "$(shasum -a 256 "$work/$file" | awk '{print $1}')" ] || { echo "$file: checksum mismatch" >&2; exit 1; }
  tar xzf "$work/$file" -C "$work" shikigami
  want=$arch
  [ "$arch" = arm64 ] || want=x86_64
  [ "$(lipo -archs "$work/shikigami")" = "$want" ] || { echo "$file is not for $want" >&2; exit 1; }
  mv "$work/shikigami" "$out/shikigami-$arch"
  chmod 755 "$out/shikigami-$arch"
done
native=arm64
[ "$(uname -m)" = arm64 ] || native=x64
[ "$("$out/shikigami-$native" --version)" = "shikigami $version" ] || { echo "$tag does not say its version" >&2; exit 1; }
# One from before this has no way to put itself into place.
if ! env -i HOME="$work/home" SHIKIGAMI_HOME="$work/home/.shikigami" PATH=/usr/bin:/bin "$out/shikigami-$native" _place >/dev/null 2>&1 || [ ! -x "$work/home/.local/bin/shikigami" ]; then
  echo "shikigami $version cannot be brought along yet; a later release can" >&2
  exit 75
fi
echo "$version" >"$out/version"
echo "shikigami $version comes with the app"
