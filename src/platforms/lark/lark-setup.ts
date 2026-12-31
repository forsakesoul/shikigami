// Lark's own command line, for somebody who never had it: fetched from its makers, checked, and signed in to.
import type { Locale } from "../../i18n.ts";
import { scopesOf } from "./scopes.ts";

type Words = { get: string; net: string; bad: string; which: string; app: string; allow: string; done: string };
const words: Record<Locale, Words> = {
  en: { get: "Downloading Lark's command line from github.com/larksuite/cli (about 15 MB)…", net: "The download did not finish. Check the network and click again in Shikigami.", bad: "The download is not the one Lark signed. Nothing was installed.", which: "Which one do you use? 1 Lark (international)  2 Feishu (China)  [1]: ", app: "1 of 2: create a Lark app that only you use. Your browser opens.", allow: "2 of 2: let it read and send messages as you. Your browser opens.", done: "Done. Go back to Shikigami." },
  zh: { get: "正在从 github.com/larksuite/cli 下载飞书命令行（约 15 MB）…", net: "没有下载完。检查一下网络，再到式神里点一次。", bad: "下载的文件不是飞书签名的，没有安装。", which: "你用的是哪个？1 飞书  2 Lark 国际版  [1]：", app: "第 1 步，共 2 步：创建一个只归你用的飞书应用。会打开浏览器。", allow: "第 2 步，共 2 步：允许它用你的账号收发消息。会打开浏览器。", done: "好了，回到式神接着来。" },
  ja: { get: "github.com/larksuite/cli から Lark のコマンドをダウンロードしています（約 15 MB）…", net: "ダウンロードが終わりませんでした。ネットワークを確認して、式神でもう一度クリックしてください。", bad: "Lark の署名がないファイルのため、インストールしていません。", which: "どちらを使っていますか？ 1 Lark（国際版）  2 Feishu（中国）  [1]: ", app: "1/2: 自分専用の Lark アプリを作ります。ブラウザーが開きます。", allow: "2/2: 自分のアカウントでの送受信を許可します。ブラウザーが開きます。", done: "完了です。式神に戻ってください。" },
  es: { get: "Descargando la línea de comandos de Lark de github.com/larksuite/cli (unos 15 MB)…", net: "La descarga no terminó. Revisa la red y vuelve a pulsar en Shikigami.", bad: "El archivo no lleva la firma de Lark. No se instaló nada.", which: "¿Cuál usas? 1 Lark (internacional)  2 Feishu (China)  [1]: ", app: "1 de 2: crea una app de Lark solo para ti. Se abre el navegador.", allow: "2 de 2: permite leer y enviar mensajes en tu nombre. Se abre el navegador.", done: "Listo. Vuelve a Shikigami." },
};
const quoted = (s: string) => "'" + s.replaceAll("'", "'\\''") + "'";

/** What Terminal runs. Every step that was done before is left out, so it can be started again at any point. */
export function larkSetup(lang: Locale, path: string): string {
  // The first is what most people with this language have, and what Enter alone takes: the other one's site does not know their account.
  const w = words[lang], say = (s: string) => "echo " + quoted(s), [first, second] = lang === "zh" ? ["feishu", "lark"] : ["lark", "feishu"];
  return [
    "#!/bin/sh", "export PATH=" + quoted(path) + ':"$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"',
    "if ! command -v lark-cli >/dev/null 2>&1; then",
    say(w.get),
    'case "$(uname -m)" in arm64) arch=arm64 ;; *) arch=amd64 ;; esac',
    "tmp=$(mktemp -d); trap 'rm -rf \"$tmp\"' EXIT; cd \"$tmp\" || exit 1",
    "from=https://github.com/larksuite/cli/releases",
    "tag=$(curl -fsSLI -o /dev/null -w '%{url_effective}' \"$from/latest\") || { " + say(w.net) + "; exit 1; }",
    'tag=${tag##*/}; file="lark-cli-${tag#v}-darwin-$arch.tar.gz"',
    'curl -fL --progress-bar "$from/download/$tag/$file" -o "$file" && curl -fsSL "$from/download/$tag/checksums.txt" -o checksums.txt || { ' + say(w.net) + "; exit 1; }",
    "want=$(awk -v f=\"$file\" '$2==f || $2==\"*\" f {print $1}' checksums.txt); got=$(shasum -a 256 \"$file\")",
    // The team is Lark's: a checksum from the same place as the file says nothing about who made it.
    '[ -n "$want" ] && [ "$want" = "${got%% *}" ] && tar xzf "$file" lark-cli && codesign --verify --strict -R=' + quoted('anchor apple generic and certificate leaf[subject.OU] = "JBRN9C6V7T"') + " lark-cli || { " + say(w.bad) + "; exit 1; }",
    'mkdir -p "$HOME/.local/bin" && install -m 755 lark-cli "$HOME/.local/bin/lark-cli" || exit 1',
    'cd "$HOME" || exit 1',
    "fi",
    "if ! lark-cli config show >/dev/null 2>&1; then",
    "printf %s " + quoted(w.which) + "; read -r n; brand=" + first + "; [ \"$n\" = 2 ] && brand=" + second,
    say(w.app), 'lark-cli config init --new --brand "$brand" || exit 1',
    "fi",
    say(w.allow), "lark-cli auth login --scope '" + scopesOf("login") + "' && " + say(w.done), "",
  ].join("\n");
}
