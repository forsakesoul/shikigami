// wechat-use and its own WeChat, for somebody who never had them: fetched, and then set up in the window that it opens.
import type { Locale } from "../../i18n.ts";
import { setupHoldPath } from "../../tool-hold.ts";
import { least } from "../../tool-needs.ts";

type Words = { chip: string; tools: string; get: string; net: string; bad: string; open: string; done: string; not: string; old: string; kept: string };
const words: Record<Locale, Words> = {
  en: { chip: "This needs a Mac with Apple silicon. Nothing was installed.", tools: "Apple's developer tools are missing. macOS now offers to install them. When that is done, click again in Shikigami.", get: "Downloading wechat-use from github.com/leeguooooo/wechat-use…", net: "The download did not finish. Check the network and click again in Shikigami.", bad: "The installation did not finish. Nothing about your everyday WeChat was changed. Click again in Shikigami to retry.", open: "A window opens now and leads through the rest: the activation code, the second WeChat and signing in there. A person approves the code, which takes 1 to 24 hours. You can close the window meanwhile and go on from Shikigami later.", done: "Done. Go back to Shikigami, it connects by itself.", not: "It is not finished yet. Click again in Shikigami to go on.", old: "This wechat-use is old, and signing in can stop at “version too low”. Upgrading it first…", kept: "The upgrade did not work. Going on with the version that is there." },
  zh: { chip: "只支持 Apple 芯片的 Mac，没有安装。", tools: "缺苹果的开发者工具，系统会弹窗问你要不要装。装好后回到式神再点一次。", get: "正在从 github.com/leeguooooo/wechat-use 下载 wechat-use…", net: "没有下载完。检查一下网络，再到式神里点一次。", bad: "没有装完。你平时用的微信没有动过。回到式神再点一次就会重试。", open: "接下来会打开一个窗口，照着做完剩下的：激活码、专用微信、在里面登录。激活码是人工审核，要 1 到 24 小时，等的时候可以关掉窗口，以后从式神里接着做。", done: "好了，回到式神，会自动连上。", not: "还没做完。回到式神再点一次，接着做。", old: "你装的 wechat-use 比较旧，扫码登录时可能提示「版本过低」。先升级它…", kept: "没有升级成功，先用现在的版本继续。" },
  ja: { chip: "Apple シリコンの Mac が必要です。何もインストールしていません。", tools: "Apple の開発者ツールがありません。macOS がインストールの確認を表示します。終わったら、式神でもう一度クリックしてください。", get: "github.com/leeguooooo/wechat-use から wechat-use をダウンロードしています…", net: "ダウンロードが終わりませんでした。ネットワークを確認して、式神でもう一度クリックしてください。", bad: "インストールが終わりませんでした。普段の WeChat は変更していません。式神でもう一度クリックするとやり直します。", open: "これからウィンドウが開きます。有効化コード、専用の WeChat、そのログインまで順に進めてください。コードは人が審査し、1〜24 時間かかります。待つ間は閉じてもかまいません。あとで式神から続けられます。", done: "完了です。式神に戻ると自動で接続されます。", not: "まだ終わっていません。式神でもう一度クリックすると続きから進めます。", old: "この wechat-use は古く、ログイン時に「バージョンが低すぎる」と出ることがあります。先に更新します…", kept: "更新できませんでした。今のバージョンのまま続けます。" },
  es: { chip: "Hace falta un Mac con Apple silicon. No se instaló nada.", tools: "Faltan las herramientas de desarrollo de Apple. macOS te ofrece instalarlas. Al terminar, vuelve a pulsar en Shikigami.", get: "Descargando wechat-use de github.com/leeguooooo/wechat-use…", net: "La descarga no terminó. Revisa la red y vuelve a pulsar en Shikigami.", bad: "La instalación no terminó. Tu WeChat de siempre no se tocó. Pulsa otra vez en Shikigami para reintentar.", open: "Ahora se abre una ventana que te guía en lo que falta: el código de activación, el otro WeChat y entrar en él. Una persona aprueba el código en 1 a 24 horas. Mientras tanto puedes cerrarla y seguir luego desde Shikigami.", done: "Listo. Vuelve a Shikigami, se conecta solo.", not: "Aún no está terminado. Pulsa otra vez en Shikigami para seguir.", old: "Este wechat-use es antiguo y al entrar puede salir «versión demasiado baja». Primero se actualiza…", kept: "No se pudo actualizar. Se sigue con la versión que hay." },
};
const INSTALLER = "https://raw.githubusercontent.com/leeguooooo/wechat-use/main/install.sh";
const SIGNS_IN = least("wechat-signin");
const quoted = (s: string) => "'" + s.replaceAll("'", "'\\''") + "'";

/** What Terminal runs. What is installed already is left as it is, so it can be started again at any point. */
export function wechatSetup(lang: Locale, path: string): string {
  const w = words[lang], say = (s: string) => "echo " + quoted(s);
  return [
    "#!/bin/sh", "export PATH=" + quoted(path) + ':"$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"',
    "if ! command -v wechat-use >/dev/null 2>&1; then",
    // A Terminal under Rosetta says x86_64.
    '[ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] || { ' + say(w.chip) + "; exit 1; }",
    // The python3 of macOS is only a stand-in until these are there.
    '[ "$(command -v python3)" != /usr/bin/python3 ] || xcode-select -p >/dev/null 2>&1 || { ' + say(w.tools) + "; xcode-select --install; exit 1; }",
    say(w.get),
    "tmp=$(mktemp -d); trap 'rm -rf \"$tmp\"' EXIT",
    "curl -fL --progress-bar " + INSTALLER + ' -o "$tmp/install.sh" || { ' + say(w.net) + "; exit 1; }",
    'bash "$tmp/install.sh" && command -v wechat-use >/dev/null 2>&1 || { ' + say(w.bad) + "; exit 1; }",
    "fi",
    // Since that version the sign-in no longer stops at "version too low" by itself.
    "have=$(wechat-use --version 2>/dev/null | sed -n 's/^[^0-9]*\\([0-9][0-9.]*\\).*/\\1/p')",
    'if [ -n "$have" ] && [ "$(printf \'%s\\n\' ' + SIGNS_IN + ' "$have" | sort -V | head -n 1)" != ' + SIGNS_IN + " ]; then",
    say(w.old),
    // The terminal runs separately from the service. Bound a mark left by a crash.
    "(", "dir=" + quoted(setupHoldPath()), "umask 077",
    'mark=$(mkdir -p "$dir" && mktemp "$dir/hold.XXXXXXXX") || mark=""',
    'until_ms=$(( ($(date +%s) + 1200) * 1000 ))',
    '[ -n "$mark" ] && printf \'{"schema":"wechat-use/maintenance/v1","until_unix_ms":%s}\\n\' "$until_ms" > "$mark" && trap \'rm -f "$mark"\' EXIT',
    "wechat-use upgrade || " + say(w.kept), ")",
    "fi",
    say(w.open), "wechat-use setup && " + say(w.done) + " || " + say(w.not), "",
  ].join("\n");
}
