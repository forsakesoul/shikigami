#!/bin/sh
# The app's last three versions, kept on the Mac that releases it. Small updates are made from them. mygo itself downloads
# them for every release, 100 MB each, and on a slow network it gives up after ten minutes and goes on without: then
# everybody downloads the whole app. release.sh runs this; archives_test.sh tries it.
#   sh app/archives.sh fetch <folder>                       what mygo asks GitHub for, from here or downloaded
#   sh app/archives.sh mygo <folder>                        a mygo that looks there first, as <folder>/mygo
#   sh app/archives.sh check <folder> <out> <version> <log>  is there a small update from each of them?
#   sh app/archives.sh keep <archive>                       one that was published
set -eu
repo=leeguooooo/shikigami
target=darwin-universal
here=$(cd "$(dirname "$0")" && pwd)
kept=${SHIKIGAMI_ARCHIVES:-$HOME/Library/Application Support/shikigami-autorelease/archives}
# How long one download may take. What is there by then is kept, and the next try goes on from it.
limit=${SHIKIGAMI_FETCH_SECONDS:-300}

size() { if [ -f "$1" ]; then wc -c <"$1" | tr -d ' '; else echo 0; fi; }
# One archive: its version and its size.
archive() {
  name=shikigami-$1-$target.tar.gz
  file=$kept/$name
  if [ ! -f "$file" ]; then
    want=$(gh api "repos/$repo/releases/tags/app-v$1" -q ".assets[] | select(.name == \"$name\") | .digest")
    case "$want" in sha256:*) ;; *) echo "$name: GitHub names no checksum" >&2; return 1 ;; esac
    if [ "$(size "$file.part")" != "$2" ] && ! curl -fsSL --connect-timeout 20 --max-time "$limit" -C - "https://github.com/$repo/releases/download/app-v$1/$name" -o "$file.part"; then
      echo "$name: not downloaded within $limit seconds, $(size "$file.part") of $2 bytes are here" >&2
      return 1
    fi
    [ "sha256:$(shasum -a 256 "$file.part" | awk '{print $1}')" = "$want" ] || { rm -f "$file.part"; echo "$name: checksum mismatch" >&2; return 1; }
    mv "$file.part" "$file"
  fi
  [ "$(size "$file")" = "$2" ] || { rm -f "$file"; echo "$name: not the size that was published" >&2; return 1; }
  ln -sf "$file" "$to/$name"
}

case "$1" in
fetch)
  to=$2
  mkdir -p "$to" "$kept"
  gh api "repos/$repo/releases?per_page=100" >"$to/releases"
  last=$(gh api "repos/$repo/releases?per_page=100" -q '[.[] | select((.draft or .prerelease | not) and (.tag_name | test("^app-v[0-9]"))) | .tag_name][0]')
  manifest=$to/update-$target.json
  curl -fsSL --connect-timeout 20 --max-time 60 --retry 3 "https://github.com/$repo/releases/download/$last/update-$target.json" -o "$manifest"
  { echo "$(plutil -extract version raw -o - "$manifest") $(plutil -extract size raw -o - "$manifest")"
    for i in 0 1; do
      v=$(plutil -extract "previous.$i.version" raw -o - "$manifest" 2>/dev/null) || break
      echo "$v $(plutil -extract "previous.$i.size" raw -o - "$manifest")"
    done; } >"$to/bases"
  # At once: together they take no longer than the slowest.
  pids=
  while read -r v size; do
    archive "$v" "$size" &
    pids="$pids $!"
  done <"$to/bases"
  bad=
  for p in $pids; do wait "$p" || bad=1; done
  [ -z "$bad" ] || { echo "not released: without the archives above everybody would have to download the whole app" >&2; exit 1; }
  ;;
mygo)
  # In a module of its own, so that the app is built as ever. Vendored code may have a file more; the module cache may not.
  work=$2/tool
  mkdir -p "$work"
  cp "$here/go.mod" "$here/go.sum" "$work"
  printf 'package main\n\nfunc main() {}\n' >"$work/main.go"
  cd "$work"
  go mod vendor
  cat >vendor/github.com/egoist/mygo/cmd/mygo/shikigami_local.go <<'EOF'
// What lies in the folder SHIKIGAMI_PUBLISHED is taken from there instead of from GitHub: the list of releases, the
// manifest of the last one and the archives. mygo checks the size and the signature of each archive as before.
package main

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
)

type localFirst struct{ http.RoundTripper }

func (t localFirst) RoundTrip(r *http.Request) (*http.Response, error) {
	if r.Method == http.MethodGet && (r.URL.Host == "github.com" || r.URL.Host == "api.github.com") {
		if f, err := os.Open(filepath.Join(os.Getenv("SHIKIGAMI_PUBLISHED"), path.Base(r.URL.Path))); err == nil {
			return &http.Response{Status: "200 OK", StatusCode: http.StatusOK, Proto: "HTTP/1.1", ProtoMajor: 1, ProtoMinor: 1, Header: http.Header{}, Body: f, ContentLength: -1, Request: r}, nil
		}
	}
	return t.RoundTripper.RoundTrip(r)
}

func init() {
	if os.Getenv("SHIKIGAMI_PUBLISHED") != "" {
		http.DefaultTransport = localFirst{http.DefaultTransport}
	}
}
EOF
  go build -mod=vendor -o "$2/mygo" github.com/egoist/mygo/cmd/mygo
  ;;
check)
  bad=
  while read -r v _; do
    [ -f "$3/shikigami-$v-to-$4-$target.delta" ] && continue
    grep -F "No delta update from $v " "$5" | grep -q "not smaller than the archive" && continue
    echo "no small update from $v" >&2
    rm -f "$kept/shikigami-$v-$target.tar.gz" # it may be the archive: the next try gets it anew
    bad=1
  done <"$2/bases"
  [ -z "$bad" ] || { echo "not released: everybody with a version above would have to download the whole app" >&2; exit 1; }
  ;;
keep)
  mkdir -p "$kept"
  cp "$2" "$kept/.new"
  mv "$kept/.new" "$kept/$(basename "$2")"
  rm -f "$kept"/*.part
  # By version, not by date.
  ls "$kept" | sed -n "s/^shikigami-\([0-9.]*\)-$target\.tar\.gz$/\1/p" | sort -t. -k1,1nr -k2,2nr -k3,3nr | tail -n +4 | while read -r v; do
    rm -f "$kept/shikigami-$v-$target.tar.gz"
  done
  ;;
*) echo "unknown: $1" >&2; exit 2 ;;
esac
