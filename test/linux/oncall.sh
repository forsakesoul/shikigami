#!/bin/sh
# On-call on Linux for somebody without Lark, with the real systemd: from the first command over a crash and an update to the
# removal. The release is made up, and no chat app is connected. Only for a computer that is thrown away afterwards.
#   sh test/linux/oncall.sh <old program> <new program> <new version>
set -eu
old=$1 new=$2 next=$3
root=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
bin="$work/式神 50% bin" unit=shikigami-oncall.service cache=$HOME/.cache/shikigami
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}" SHIKIGAMI_LANG=en SHIKIGAMI_HOME="$work/data" SHIKIGAMI_INSTALL_DIR="$bin" SHIKIGAMI_INSTALL_SKILL=0
file=$HOME/.config/systemd/user/$unit
[ ! -e "$file" ] || { echo "On-call is installed here; this test is not for such a computer" >&2; exit 1; }
show() { systemctl --user status "$unit" --no-pager || true; journalctl --user --no-pager -n 40 || true; cat "$file" "$work/data/oncall/error.log" || true; tail -n 20 "$cache/update.log" || true; }
until_() { what=$1 left=$2; shift 2; until "$@"; do left=$((left - 1)); [ "$left" -gt 0 ] || { echo "Not in time: $what" >&2; show; exit 1; }; sleep 1; done; echo "ok $what"; }
check() { what=$1; shift; "$@" || { echo "Wrong: $what" >&2; show; exit 1; }; echo "ok $what"; }

mkdir -p "$work/bin" "$work/release" "$bin"
publish() {
  cp "$1" "$work/shikigami"
  tar czf "$work/release/program.tar.gz" -C "$work" shikigami
  printf '{"tag_name":"v%s"}' "$2" > "$work/release/latest"
}
cat > "$work/bin/gh" <<SH
#!/bin/sh
while [ "\$1" != -p ]; do shift; done
cp "$work/release/program.tar.gz" "\$2"
sha256sum "\$2" > "\$2.sha256"
SH
chmod +x "$work/bin/gh"
python3 -m http.server 18481 --bind 127.0.0.1 --directory "$work/release" >/dev/null 2>&1 &
server=$!
# The next test here starts with the environment as it was.
trap 'kill $server; systemctl --user unset-environment SHIKIGAMI_LANG SHIKIGAMI_INSTALL_DIR SHIKIGAMI_INSTALL_SKILL SHIKIGAMI_UPGRADE_LATEST_URL SHIKIGAMI_UPGRADE_INSTALLER; systemctl --user disable --now "$unit" >/dev/null 2>&1 || true; rm -f "$file"; rm -rf "$work"' EXIT
export PATH="$bin:$work/bin:$PATH" SHIKIGAMI_UPGRADE_LATEST_URL=http://127.0.0.1:18481/latest SHIKIGAMI_UPGRADE_INSTALLER="$root/install.sh"
systemctl --user set-environment "SHIKIGAMI_LANG=en" "SHIKIGAMI_INSTALL_DIR=$bin" "SHIKIGAMI_INSTALL_SKILL=0" \
  "SHIKIGAMI_UPGRADE_LATEST_URL=$SHIKIGAMI_UPGRADE_LATEST_URL" "SHIKIGAMI_UPGRADE_INSTALLER=$SHIKIGAMI_UPGRADE_INSTALLER"

was=$("$old" --version)
publish "$old" "${was#shikigami }"
sh "$root/install.sh"
command -v lark-cli >/dev/null && { echo "lark-cli is here; this test is about being without it" >&2; exit 1; }
# Without Lark, install means the service.
said=$(shikigami oncall install)
echo "$said"
check "it says how to connect a chat app" sh -c 'echo "$1" | grep -q "shikigami slack connect"' - "$said"
pid() { systemctl --user show -p MainPID --value "$unit"; }
online() { [ "$(pid)" -gt 0 ] && [ "$(shikigami oncall status | jq -r .online)" = true ]; }
# Another process than that one. What it reports may be a few seconds old, so the process itself is looked at.
other() { now=$(pid); [ "$now" -gt 0 ] && [ "$now" != "$1" ] && online; }
until_ "on-call runs without Lark" 60 online
check "it comes back after a sign-in" systemctl --user is-enabled --quiet "$unit"
first=$(pid)
kill -9 "$first"
until_ "after a crash it is started again" 60 other "$first"
second=$(pid)
check "set up again, the same one goes on" sh -c 'shikigami oncall prepare >/dev/null && [ "$(systemctl --user show -p MainPID --value shikigami-oncall.service)" = '"$second"' ]'

publish "$new" "$next"
shikigami upgrade
until_ "the new version runs" 90 other "$second"
check "that is the new program" sh -c '[ "$(shikigami --version)" = "shikigami '"$next"'" ] && ! ls -l /proc/'"$(pid)"'/exe | grep -q deleted'
check "one receiver, not two" [ "$(pgrep -fc 'lark oncall serve')" = 1 ]

third=$(pid)
shikigami oncall uninstall
check "removed" sh -c '[ ! -e "$1" ] && ! kill -0 '"$third"' 2>/dev/null' - "$file"
check "a unit of somebody else is left alone" sh -c 'printf "[Service]\nExecStart=/bin/true\n" > "$1"; ! shikigami oncall prepare 2>/dev/null && grep -q /bin/true "$1"' - "$file"
echo "On-call works on Linux"
