#!/bin/sh
set -eu
# The same order as src/i18n.ts: SHIKIGAMI_LANG, OCS_LANG, the locale, the system language of a Mac, English.
lang=${SHIKIGAMI_LANG:-${OCS_LANG:-${LC_ALL:-${LC_MESSAGES:-}}}}
case "$lang" in ''|C|C.*|POSIX)
  lang=${LANG:-}
  case "$lang" in ''|C|C.*|POSIX|en|en[_.-]*)
    lang=en
    if [ "$(uname -s)" = Darwin ]; then lang=$(defaults read -g AppleLanguages 2>/dev/null | sed -n '2s/[^A-Za-z]*\([A-Za-z]*\).*/\1/p') || lang=en; fi ;;
  esac ;;
esac
# say <English> <Chinese> <Japanese> <Spanish>
say() {
  case "$lang" in
    zh|zh[_.-]*) echo "$2" ;;
    ja|ja[_.-]*) echo "$3" ;;
    es|es[_.-]*) echo "$4" ;;
    *) echo "$1" ;;
  esac
}
repo=leeguooooo/shikigami
dest=${SHIKIGAMI_INSTALL_DIR:-"$HOME/.local/bin"}
version=${SHIKIGAMI_VERSION:-latest}
case "$(uname -s)" in
  Darwin) os=darwin ;;
  Linux) os=linux ;;
  *) say 'Unsupported system' '不支持这个系统' 'このシステムには対応していません' 'Sistema no compatible' >&2; exit 1 ;;
esac
case "$(uname -m)" in
  arm64|aarch64) arch=arm64 ;;
  x86_64|amd64) arch=x64 ;;
  *) say 'Unsupported architecture' '不支持这种处理器' 'このプロセッサには対応していません' 'Arquitectura no compatible' >&2; exit 1 ;;
esac
# Homebrew looks after this one: a copy put over its link would be a second program that nobody updates.
if [ -L "$dest/shikigami" ] && [ -x "$dest/shikigami" ]; then
  target=$(readlink "$dest/shikigami")
  case "$target" in
    */bin/shikigami) if [ -d "${target%/bin/shikigami}/Cellar/shikigami" ]; then
      say 'Homebrew looks after this Shikigami; updating it there.' '这份式神由 Homebrew 管，改用 Homebrew 更新。' 'この式神は Homebrew が管理しています。Homebrew で更新します。' 'Homebrew se encarga de este Shikigami; se actualiza desde allí.'
      exec "$dest/shikigami" upgrade
    fi ;;
  esac
fi
file="shikigami-$os-$arch.tar.gz"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
case "$version" in
  latest) set -- ;;
  v[0-9]*) set -- "$version" ;;
  *) say 'Invalid version' '版本号不对' 'バージョンの指定が正しくありません' 'Versión no válida' >&2; exit 1 ;;
esac
path=latest/download
if [ "$version" != latest ]; then path=download/$version; fi
sum() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi; }
# Signed after the release (app/sign-cli.sh): macOS keeps what the user allowed it over updates. Whatever is wrong with
# that one, or when there is none, it is the usual one below.
signed() {
  s="shikigami-darwin-$arch-signed.tar.gz"
  mkdir signed && cd signed || return 1
  if ! command -v gh >/dev/null 2>&1 || ! gh release download "$@" -R "$repo" -p "$s" -p "$s.sha256" || [ ! -f "$s" ] || [ ! -f "$s.sha256" ]; then
    for asset in "$s.sha256" "$s"; do curl -fsSL "https://github.com/$repo/releases/$path/$asset" -o "$asset" || return 1; done
  fi
  want=$(awk 'NR==1{print $1}' "$s.sha256") && have=$(sum "$s") && [ -n "$want" ] && [ "$want" = "${have%% *}" ] || return 1
  tar xzf "$s" shikigami && [ -f shikigami ] && [ ! -L shikigami ] || return 1
  codesign --verify --strict -R="identifier \"shikigami-$arch\" and anchor apple generic and certificate leaf[subject.OU] = \"6ZPXG4KVVS\"" shikigami || return 1
  runs=$(SHIKIGAMI_NO_UPDATE_CHECK=1 ./shikigami --version </dev/null) || return 1
  case "$version:$runs" in latest:"shikigami "[0-9]*|"v${runs#shikigami }:$runs") ;; *) return 1 ;; esac
}
if [ "$os" = darwin ] && (signed "$@") >/dev/null 2>&1; then
  mv signed/shikigami shikigami
else
if ! command -v gh >/dev/null 2>&1 || ! gh release download "$@" -R "$repo" -p "$file" -p "$file.sha256"; then
  for asset in "$file" "$file.sha256"; do
    curl -fsSL "https://github.com/$repo/releases/$path/$asset" -o "$asset" || {
      [ "$version" = latest ] || say "$version could not be downloaded. It may have been taken back; without SHIKIGAMI_VERSION you get the newest one. Nothing was changed." \
        "下载不到 $version，可能已经撤回。去掉 SHIKIGAMI_VERSION 会装最新版。什么都没动。" \
        "$version をダウンロードできませんでした。取り下げられた可能性があります。SHIKIGAMI_VERSION を外すと最新版が入ります。何も変更していません。" \
        "No se pudo descargar $version. Puede que se haya retirado; sin SHIKIGAMI_VERSION se instala la más reciente. No se cambió nada." >&2
      exit 1
    }
  done
fi
expected=$(awk 'NR==1{print $1}' "$file.sha256")
actual=$(sum "$file")
[ "$expected" = "${actual%% *}" ] || { say 'Checksum mismatch' '校验和对不上，没有安装' 'チェックサムが一致しないため、インストールを中止しました' 'La suma de verificación no coincide; no se instaló' >&2; exit 1; }
tar xzf "$file" shikigami
fi
[ -f shikigami ] && [ ! -L shikigami ] || exit 1
if [ "$os" = darwin ]; then codesign --verify shikigami; fi
mkdir -p "$dest"
stage=$(mktemp "$dest/.shikigami.XXXXXXXX")
trap 'rm -rf "$tmp"; rm -f "$stage"' EXIT
install -m 755 shikigami "$stage"
upgrading=0
if [ -x "$dest/shikigami" ]; then upgrading=1; fi
mv -f "$stage" "$dest/shikigami"
if [ "$upgrading" = 1 ] && [ "${SHIKIGAMI_REFRESH:-1}" = 1 ]; then
  if "$dest/shikigami" --version | awk '$1=="shikigami" {split($2,v,"."); ok=(v[1]+0>0 || v[2]+0>=4)} END {exit !ok}'; then
    SHIKIGAMI_NO_UPDATE_CHECK=1 "$dest/shikigami" lark _refresh ||
      say 'Installed. Check running services with shikigami lark status and shikigami oncall status.' \
        '已安装。用 shikigami lark status 和 shikigami oncall status 看看服务是否正常。' \
        'インストールしました。shikigami lark status と shikigami oncall status でサービスの状態を確認してください。' \
        'Instalado. Comprueba los servicios con shikigami lark status y shikigami oncall status.' >&2
  fi
fi
if command -v shiki >/dev/null 2>&1 || [ -e "$dest/shiki" ] || [ -L "$dest/shiki" ]; then
  say 'shiki already exists. Run shikigami.' '已经有 shiki 这个命令，请用 shikigami。' 'shiki という名前のコマンドがすでにあります。shikigami を使ってください。' 'Ya existe un comando shiki. Usa shikigami.'
else
  ln -s shikigami "$dest/shiki"
fi
say "Installed $dest/shikigami" "已安装到 $dest/shikigami" "インストールしました: $dest/shikigami" "Instalado en $dest/shikigami"
# A new user goes on in the app: it asks what is left and needs no command. Only where somebody sits in front of
# a Mac and has none yet; never over ssh, in CI or with an upgrade.
if [ "$os" = darwin ] && [ "$upgrading" = 0 ] && [ "${SHIKIGAMI_INSTALL_APP:-1}" != 0 ] && [ -z "${SSH_CONNECTION:-}${CI:-}" ] &&
  [ "$(launchctl managername 2>/dev/null)" = Aqua ] && [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 13 ] &&
  [ ! -d "${SHIKIGAMI_APP_DIR:-/Applications}/Shikigami.app" ] && [ ! -d "$HOME/Applications/Shikigami.app" ]; then
  app=1
else
  app=0
fi
# The skill is how an agent learns that Shikigami is here. Releases before 0.14.6 have none.
if [ "${SHIKIGAMI_INSTALL_SKILL:-1}" != 0 ] && "$dest/shikigami" skill --help </dev/null >/dev/null 2>&1; then
  "$dest/shikigami" skill install </dev/null ||
    say 'The skill was not installed. Try again: shikigami skill install' 'skill 没装上，请再试：shikigami skill install' \
      'スキルをインストールできませんでした。もう一度お試しください: shikigami skill install' 'No se instaló la skill. Inténtalo de nuevo: shikigami skill install' >&2
fi
if [ "$app" = 1 ]; then
  say 'Installing the Mac app too (without it: SHIKIGAMI_INSTALL_APP=0)' '接着安装式神的 Mac App（不想装：SHIKIGAMI_INSTALL_APP=0）' \
    '続けて Mac アプリを入れます（不要な場合: SHIKIGAMI_INSTALL_APP=0）' 'Se instala también la app para Mac (sin ella: SHIKIGAMI_INSTALL_APP=0)'
  # That installer reads a variable of the same name, for tests, as the place of the app.
  if curl -fsSL "https://github.com/$repo/releases/download/app-v0.2.0/install.sh" -o app.sh && env -u SHIKIGAMI_INSTALL_DIR sh app.sh </dev/null; then
    say 'The app is open. Go on there.' 'App 已打开，接下来在窗口里点几下就好。' 'アプリを開きました。続きはアプリで進めてください。' 'La app está abierta. Sigue ahí.'
  else
    say 'The app was not installed. Shikigami works without it. Try again: shikigami app install' 'App 没装上，不影响使用命令行。再试一次：shikigami app install' \
      'アプリを入れられませんでした。コマンドはそのまま使えます。もう一度: shikigami app install' 'No se instaló la app. El comando funciona sin ella. Inténtalo de nuevo: shikigami app install' >&2
  fi
fi
# A new Mac does not have ~/.local/bin in PATH. The app and the services find the command there, a terminal does not.
case "$upgrading:$PATH:" in 1:*|*":$dest:"*) ;; *)
  case "$os:${SHELL:-}" in *:*/zsh) rc=.zshrc ;; linux:*/bash) rc=.bashrc ;; *:*/bash) rc=.bash_profile ;; *) rc=.profile ;; esac
  say "To type shikigami in a terminal, run this once and open a new one:" "想在终端里直接用 shikigami，运行一次下面这条，再开一个新终端：" \
    "ターミナルで shikigami を使うには、次を一度実行してから新しいターミナルを開いてください:" "Para usar shikigami en una terminal, ejecuta esto una vez y abre otra:"
  echo "  echo 'export PATH=\"$dest:\$PATH\"' >> ~/$rc" ;;
esac
# Last: whether the user is fine with the anonymous count, where there is no app that asks. Only a person at a terminal is
# asked, for 30 seconds at most, and no answer is no. A session, CI and an update in the background are not.
if [ -z "${CI:-}" ] && (: </dev/tty) 2>/dev/null; then
  "$dest/shikigami" stats ask </dev/tty >/dev/tty 2>/dev/null || :
fi
