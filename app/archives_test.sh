#!/bin/sh
# Tries archives.sh with a GitHub made of files: nothing is loaded from the network.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
hub=$tmp/hub
mkdir "$hub" "$tmp/bin"
name() { echo "shikigami-$1-darwin-universal.tar.gz"; }
for v in 1.9.0 1.10.0 1.10.1; do echo "the app $v" >"$hub/$(name $v)"; done
bytes() { wc -c <"$hub/$(name "$1")" | tr -d ' '; }
cat >"$hub/update-darwin-universal.json" <<EOF
{"version":"1.10.1","size":$(bytes 1.10.1),"previous":[{"version":"1.10.0","size":$(bytes 1.10.0)},{"version":"1.9.0","size":$(bytes 1.9.0)}]}
EOF
cat >"$tmp/bin/gh" <<'EOF'
#!/bin/sh
case "$2" in
*/releases/tags/app-v*) v=${2##*app-v}; echo "sha256:$(shasum -a 256 "$HUB/shikigami-$v-darwin-universal.tar.gz" | awk '{print $1}')" ;;
*) if [ "${3:-}" = -q ]; then echo app-v1.10.1; else echo '[]'; fi ;;
esac
EOF
cat >"$tmp/bin/curl" <<'EOF'
#!/bin/sh
for a in "$@"; do case "$a" in https:*) url=$a ;; esac; to=$a; done
f=${url##*/}
echo "$f" >>"$HUB/asked"
case "$f" in *"${SLOW:-nothing}"*) printf 'the' >"$to"; exit 28 ;; esac
cp "$HUB/$f" "$to"
EOF
chmod +x "$tmp/bin/gh" "$tmp/bin/curl"
export HUB="$hub" PATH="$tmp/bin:$PATH" SHIKIGAMI_ARCHIVES="$tmp/kept"
run() { sh "$here/archives.sh" "$@" 2>"$tmp/said"; }
fail() { echo "failed: $*" >&2; cat "$tmp/said" >&2; exit 1; }

# One that does not arrive stops the release and says so. The others are kept.
export SLOW=1.10.0
if run fetch "$tmp/a"; then fail "went on without an archive"; fi
unset SLOW
grep -q "$(name 1.10.0): not downloaded within 300 seconds, 3 of" "$tmp/said" || fail "does not say which"
[ -f "$tmp/kept/$(name 1.10.1)" ] && [ -f "$tmp/kept/$(name 1.9.0)" ] || fail "lost the others"
# The next try asks for that one alone.
: >"$hub/asked"
run fetch "$tmp/b" || fail "second try"
[ "$(grep -c tar.gz "$hub/asked")" = 1 ] || fail "downloaded again what was here"
for v in 1.9.0 1.10.0 1.10.1; do cmp -s "$tmp/b/$(name $v)" "$hub/$(name $v)" || fail "$v is not there"; done
# A kept one that is damaged is not used.
echo x >"$tmp/kept/$(name 1.9.0)"
if run fetch "$tmp/c"; then fail "took a damaged archive"; fi
run fetch "$tmp/c" || fail "did not get it anew"

# Without a small update nothing goes out, unless it would be no smaller.
mkdir "$tmp/out"
for v in 1.10.0 1.10.1; do : >"$tmp/out/shikigami-$v-to-1.11.0-darwin-universal.delta"; done
echo "No delta update from 1.9.0 for darwin-universal: downloading: context deadline exceeded" >"$tmp/log"
if run check "$tmp/b" "$tmp/out" 1.11.0 "$tmp/log"; then fail "went on without a small update"; fi
grep -q "no small update from 1.9.0" "$tmp/said" || fail "does not say from which"
echo "No delta update from 1.9.0 for darwin-universal: it is not smaller than the archive" >"$tmp/log"
run check "$tmp/b" "$tmp/out" 1.11.0 "$tmp/log" || fail "stopped for one that is no smaller"

# The newest three stay, by version.
run fetch "$tmp/d" || fail "third try"
echo "the app 1.11.0" >"$tmp/$(name 1.11.0)"
run keep "$tmp/$(name 1.11.0)" || fail keep
[ "$(ls "$tmp/kept" | tr '\n' ' ')" = "$(name 1.10.0) $(name 1.10.1) $(name 1.11.0) " ] || fail "keeps $(ls "$tmp/kept")"
echo "the archives are kept as they should be"
