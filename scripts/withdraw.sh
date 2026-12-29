#!/bin/sh
# Takes back a bad release, so that no further computer installs it. For whoever publishes the releases.
#   sh scripts/withdraw.sh v0.83.0                says what it would change; app-v0.25.0 for the Mac app
#   sh scripts/withdraw.sh v0.83.0 --yes          does it: the release becomes a draft, the one before it the newest
#   sh scripts/withdraw.sh v0.83.0 --back --yes   publishes it again
# Computers that have it keep it. For them publish the good code with a higher version: they install that at once.
set -eu
repo=leeguooooo/shikigami
tap=leeguooooo/homebrew-tap
usage() { echo "usage: sh scripts/withdraw.sh v1.2.3 | app-v1.2.3 [--back] [--yes]" >&2; exit 2; }
tag=${1:-} yes= back=
[ $# -gt 0 ] || usage
shift
for a in "$@"; do case "$a" in --yes) yes=1 ;; --back) back=1 ;; *) usage ;; esac; done
echo "$tag" | grep -qE '^(app-)?v[0-9]+\.[0-9]+\.[0-9]+$' || usage
prefix=${tag%%[0-9]*} version=${tag##*v}

# Those of the same kind, the highest last. Marked as prerelease counts as neither.
list() {
  gh release list -R "$repo" -L 200 --json tagName,isDraft,isPrerelease -q ".[] | select(.isPrerelease | not) | select(.isDraft == $1) | .tagName" |
    grep -E "^$prefix[0-9]+\.[0-9]+\.[0-9]+$" | sed "s/^$prefix//" | sort -t. -k1,1n -k2,2n -k3,3n || true
}
older() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n -k3,3n | head -1)" = "$1" ]; }
out=$(list false)
if [ -n "$back" ]; then
  list true | grep -qxF "$version" || { echo "$tag is no draft" >&2; exit 1; }
  newest=$(printf '%s\n%s\n' "$out" "$version" | sort -t. -k1,1n -k2,2n -k3,3n | tail -1)
  echo "$tag: draft -> published"
else
  echo "$out" | grep -qxF "$version" || { echo "$tag is not published" >&2; exit 1; }
  newest=$(echo "$out" | grep -vxF "$version" | tail -1)
  [ -n "$newest" ] || { echo "nothing is left besides $tag" >&2; exit 1; }
  echo "$tag: published -> draft. Its downloads are gone; who has it keeps it"
fi
echo "the newest is then: $prefix$newest"
echo "Homebrew: the tap is asked to follow, which takes a few minutes. Until then its download fails and changes nothing"
# An app that was made for a newer command shows less with an older one, and says so.
if [ -z "$back" ] && [ "$prefix" = v ]; then
  prefix=app-v
  app=$(list false | tail -1)
  prefix=v
  wants=$([ -z "$app" ] || gh api -H 'accept: application/vnd.github.raw' "repos/$repo/contents/app/desk/link/behind.go?ref=app-v$app" | sed -n 's/^const Wants = "\(.*\)"$/\1/p')
  if [ -n "$wants" ] && older "$newest" "$wants"; then
    echo "note: app-v$app was made for $wants and shows a hint until a newer command is out. To take it back too: sh scripts/withdraw.sh app-v$app"
  fi
fi
if [ -z "$yes" ]; then echo "nothing was changed; add --yes to do it"; exit 0; fi

if [ -n "$back" ]; then
  gh release edit "$tag" -R "$repo" --draft=false --latest=false
  [ "$prefix" = app-v ] || gh release edit "v$newest" -R "$repo" --latest
else
  # First the way for everybody who asks now, then the release itself. That mark belongs to the command, never to the app.
  [ "$prefix" = app-v ] || gh release edit "v$newest" -R "$repo" --latest
  gh release edit "$tag" -R "$repo" --draft
  echo "to undo it: sh scripts/withdraw.sh $tag --back --yes"
fi
gh workflow run shikigami.yml -R "$tap" || echo "Homebrew follows by itself within 15 minutes"
