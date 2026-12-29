#!/bin/sh
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
export PATH="$tmp:$PATH" SHIKIGAMI_INSTALL_DIR="$tmp/bin" SOURCE="$tmp"
cp "$1" shikigami
tar cf - shikigami | gzip -1 > fixture.tar.gz
cat >gh <<'SH'
#!/bin/sh
set -eu
while [ "$1" != "-p" ]; do shift; done
cp "$SOURCE/fixture.tar.gz" "$2"
shasum -a 256 "$2" > "$2.sha256"
if [ -f "$SOURCE/corrupt" ]; then echo bad >> "$2"; fi
SH
chmod +x gh
export HOME="$tmp/home" SHIKIGAMI_HOME="$tmp/home/.shikigami" OCS_HOME="$tmp/home/.ocs" SHIKIGAMI_NO_UPDATE_CHECK=1 SHIKIGAMI_LANG=en
unset CLAUDE_CONFIG_DIR CODEX_HOME PI_CODING_AGENT_DIR
mkdir -p "$HOME/.claude"
# The app comes along only for somebody new in front of a Mac. Nothing is fetched here: curl is a stand-in.
export SHIKIGAMI_APP_DIR="$tmp/apps"
cat >curl <<'SH'
#!/bin/sh
while [ "$1" != "-o" ]; do shift; done
echo 'echo "${SHIKIGAMI_INSTALL_DIR:-none}" >> "$SOURCE/app-installs"' > "$2"
SH
printf '#!/bin/sh\n[ "$1" = managername ] && echo Aqua\n' > launchctl
chmod +x curl launchctl
came() { cat app-installs 2>/dev/null | wc -l | tr -d ' '; }
for how in CI=1 SSH_CONNECTION=x SHIKIGAMI_INSTALL_APP=0; do
  env -u CI -u SSH_CONNECTION "$how" sh "$root/install.sh"
  [ "$(came)" = 0 ]
  rm -rf "$tmp/bin"
done
if [ "$(uname -s)" = Darwin ]; then
  env -u CI -u SSH_CONNECTION sh "$root/install.sh"
  [ "$(cat app-installs)" = none ]
  env -u CI -u SSH_CONNECTION sh "$root/install.sh" # an upgrade
  [ "$(came)" = 1 ]
  rm -rf "$tmp/bin"
fi
# Where Homebrew looks after it, Homebrew updates it, and its link stays.
mkdir -p "$tmp/brew/bin" "$tmp/brew/Cellar/shikigami" "$tmp/linked"
printf '#!/bin/sh\necho "$*" >> "%s/brewed"\n' "$tmp" > "$tmp/brew/bin/shikigami"
chmod +x "$tmp/brew/bin/shikigami"
ln -s "$tmp/brew/bin/shikigami" "$tmp/linked/shikigami"
SHIKIGAMI_INSTALL_DIR="$tmp/linked" sh "$root/install.sh"
[ "$(cat brewed)" = upgrade ] && [ -L "$tmp/linked/shikigami" ]
rm -rf "$tmp/brew" # uninstalled there: a new installation
SHIKIGAMI_INSTALL_APP=0 SHIKIGAMI_INSTALL_DIR="$tmp/linked" sh "$root/install.sh"
[ ! -L "$tmp/linked/shikigami" ] && [ -x "$tmp/linked/shikigami" ]
rm -rf "$HOME/.claude/skills" launchctl curl
sh "$root/install.sh"
"$tmp/bin/shiki" help
skill="$HOME/.claude/skills/shikigami/SKILL.md"
cmp "$root/skills/shikigami/SKILL.md" "$skill"
[ ! -e "$HOME/.codex" ]
echo mine > "$skill"
"$tmp/bin/shiki" lark oncall help | grep -q 'Shikigami cover all'
"$tmp/bin/shikigami" lark oncall status | grep -q '"mode":"standby"'
printf 'preserve' > "$SHIKIGAMI_HOME/oncall/sentinel"
sh "$root/install.sh"
test "$(cat "$SHIKIGAMI_HOME/oncall/sentinel")" = preserve
test "$(cat "$skill")" = mine
rm "$skill"
SHIKIGAMI_INSTALL_SKILL=0 sh "$root/install.sh"
[ ! -e "$skill" ]
rm "$tmp/bin/shiki"
printf '#!/bin/sh\necho occupied\n' > shiki
chmod +x shiki
sh "$root/install.sh"
[ ! -e "$tmp/bin/shiki" ]
touch corrupt
if sh "$root/install.sh"; then exit 1; fi
"$tmp/bin/shikigami" help
