#!/bin/sh
# An update on Linux with the real systemd: the service finds a new version, installs it with the real installer and goes
# on as that version. Lark and the release are made up. Only for a computer that is thrown away afterwards.
#   sh test/linux/update.sh <old program> <new program> <new version>
set -eu
old=$1 new=$2 next=$3
root=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
bin=$HOME/.local/bin unit=shikigami-lark.service cache=$HOME/.cache/shikigami log=$HOME/.ocs/lark/poller.log
[ ! -e "$bin/shikigami" ] || { echo "Shikigami is installed here; this test is not for such a computer" >&2; exit 1; }
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}" SHIKIGAMI_LANG=en
until_() { # until_ <what> <seconds> <command>
  what=$1 left=$2; shift 2
  until "$@"; do left=$((left - 1)); [ "$left" -gt 0 ] || { echo "Not in time: $what" >&2; show; exit 1; }; sleep 1; done
  echo "ok $what"
}
check() { what=$1; shift; "$@" || { echo "Wrong: $what" >&2; show; exit 1; }; echo "ok $what"; }
show() {
  systemctl --user status "$unit" --no-pager || true
  journalctl --user --no-pager -n 40 || true
  tail -n 20 "$log" "$cache/update.log" "$cache/update-check.json" || true
}

mkdir "$work/bin" "$work/release"
publish() { # publish <program> <version>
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
cat > "$work/bin/lark-cli" <<'SH'
#!/bin/sh
case "$1 $2" in
"auth status") echo '{"identities":{"user":{"openId":"ou_owner0001","status":"ready"}}}' ;;
*) echo '{"ok":true,"data":{}}' ;;
esac
SH
chmod +x "$work/bin/gh" "$work/bin/lark-cli"
python3 -m http.server 18480 --bind 127.0.0.1 --directory "$work/release" >/dev/null 2>&1 &
server=$!
trap 'kill $server; systemctl --user disable --now "$unit" >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
export PATH="$bin:$work/bin:$PATH" OCS_LARK_CLI="$work/bin/lark-cli" SHIKIGAMI_UPGRADE_LATEST_URL=http://127.0.0.1:18480/latest SHIKIGAMI_UPGRADE_INSTALLER="$root/install.sh"
# What the user's services start with. CI is not in there: with it nothing updates itself.
systemctl --user set-environment "PATH=$PATH" "OCS_LARK_CLI=$OCS_LARK_CLI" "SHIKIGAMI_LANG=en" \
  "SHIKIGAMI_UPGRADE_LATEST_URL=$SHIKIGAMI_UPGRADE_LATEST_URL" "SHIKIGAMI_UPGRADE_INSTALLER=$SHIKIGAMI_UPGRADE_INSTALLER"

was=$("$old" --version)
publish "$old" "${was#shikigami }"
SHIKIGAMI_INSTALL_SKILL=0 sh "$root/install.sh"
mkdir -p "$HOME/.claude"
skill=$HOME/.claude/skills/shikigami/SKILL.md
[ ! -e "$skill" ]
shikigami lark autostart on
shikigami lark start
pid() { systemctl --user show -p MainPID --value "$unit"; }
runs() { [ "$(pid)" -gt 0 ] && [ "$(jq -r .pid "$HOME/.ocs/lark/poller.json" 2>/dev/null)" = "$(pid)" ]; }
until_ "systemd runs the service" 30 runs
first=$(pid)

publish "$new" "$next"
printf '{"next_at":0,"behind_at":1}\n' > "$cache/update-check.json"
until_ "the new version is installed by itself" 120 sh -c '[ "$(shikigami --version)" = "shikigami '"$next"'" ]'
moved() { runs && [ "$(pid)" != "$first" ]; }
until_ "systemd runs another process" 90 moved
sleep 10
check "it stays" moved
check "that is the new program" sh -c '! ls -l /proc/'"$(pid)"'/exe | grep -q deleted'
check "one service, not two" [ "$(pgrep -fc 'shikigami lark serve')" = 1 ]
until_ "the installer came to its end: the skill is there" 30 [ -s "$skill" ]
check "the update says it is done" grep -q "upgraded to $next" "$cache/update.log"
check "no failure is noted" sh -c '[ "$(jq -r ".fails // 0" '"$cache"'/update-check.json)" = 0 ]'
