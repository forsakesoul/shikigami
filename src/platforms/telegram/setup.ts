// `shikigami telegram connect | disconnect | read`: what a person or a session does with Telegram besides messages and on-call.
import type { Locale } from "../../i18n.ts";
import { TELEGRAM_CHAT_RE, rowsOf, telegramJson } from "./chat.ts";
import { telegramLogin, telegramLogout, telegramRunner, telegramSessionPath } from "./gramjs.ts";
import type { CliRun } from "../types.ts";

export interface Words { risk: string; go: string; next: string; gone: string; kept: string; stopped: string; usage: string; signin: string }
export const words: Record<Locale, Words> = {
  en: {
    risk: "Before you connect Telegram:\n· Shikigami signs in as you, through the Telegram API, like another device of yours. The sign-in stays in a file on this computer that only you can read. Whoever has that file has your whole account.\n· Telegram's terms forbid using its data to build or run AI, unless everybody concerned agrees. Replies written by an AI may fall under that, and Telegram may restrict your account. You bear that risk.\n· This is a trial. Nobody has tried it with a real account yet.",
    go: "Press Return to go on, or Ctrl-C to stop: ", next: "On-call starts on trial: replies are written and shown, not sent. Next: shikigami telegram oncall cover <name>",
    gone: "Disconnected. The sign-in on this computer is deleted, and Telegram has ended it.", kept: "Disconnected. The sign-in on this computer is deleted, but Telegram did not confirm that it ended it. End it in Telegram under Settings → Devices.",
    stopped: "Nobody is covered in Telegram any more.", usage: "usage: shikigami telegram connect | disconnect | read <chat>", signin: "Telegram is not connected: shikigami telegram connect",
  },
  zh: {
    risk: "连接 Telegram 之前：\n· 式神通过 Telegram API 用你本人的账号登录，等于多了一台设备。登录信息存在这台电脑上只有你能读的文件里，谁拿到它就拿到你的整个账号。\n· Telegram 的条款禁止拿它的数据开发或运行 AI，除非相关的人都同意。AI 写的回复可能算在内，Telegram 有可能限制你的账号，后果要自己承担。\n· 这是试用功能，还没有人用真实账号试过。",
    go: "按回车继续，按 Ctrl-C 停止：", next: "值班先试写：回复写好给你看，不发出去。下一步：shikigami telegram oncall cover <名字>",
    gone: "已断开。这台电脑上的登录已删除，Telegram 也已结束这次登录。", kept: "已断开。这台电脑上的登录已删除，但 Telegram 没有确认结束。请到 Telegram 的 设置 → 设备 里结束它。",
    stopped: "Telegram 里已不再接管任何人。", usage: "用法：shikigami telegram connect | disconnect | read <会话>", signin: "还没有连接 Telegram：shikigami telegram connect",
  },
  ja: {
    risk: "Telegram を接続する前に:\n· 式神は Telegram API を使い、あなた本人として、もう 1 台の端末のようにログインします。ログイン情報はこのコンピューターの、あなただけが読めるファイルに保存します。そのファイルを持つ人はアカウント全体を使えます。\n· Telegram の規約は、関係者全員の同意がない限り、データを AI の開発や運用に使うことを禁じています。AI が書く返信も該当し、アカウントが制限されるおそれがあります。その責任は自分で負うことになります。\n· これは試用版です。実際のアカウントではまだ誰も試していません。",
    go: "続けるには Return、やめるには Ctrl-C を押してください: ", next: "当番は試し書きから始まります。返信は書いて表示するだけで、送信しません。次: shikigami telegram oncall cover <名前>",
    gone: "切断しました。このコンピューターのログイン情報を削除し、Telegram 側でもログアウトしました。", kept: "切断しました。このコンピューターのログイン情報は削除しましたが、Telegram 側でログアウトできたか確認できません。Telegram の「設定」→「デバイス」で終了してください。",
    stopped: "Telegram では誰にも対応していません。", usage: "使い方: shikigami telegram connect | disconnect | read <チャット>", signin: "Telegram が未接続です: shikigami telegram connect",
  },
  es: {
    risk: "Antes de conectar Telegram:\n· Shikigami inicia sesión como tú, con la API de Telegram, como otro dispositivo tuyo. La sesión queda en un archivo de este ordenador que solo tú puedes leer. Quien tenga ese archivo tiene toda tu cuenta.\n· Las condiciones de Telegram prohíben usar sus datos para crear o hacer funcionar una IA, salvo que todos los afectados estén de acuerdo. Las respuestas escritas por una IA pueden contar, y Telegram podría restringir tu cuenta. El riesgo es tuyo.\n· Es una prueba. Nadie lo ha probado aún con una cuenta real.",
    go: "Pulsa Intro para seguir o Ctrl-C para parar: ", next: "La guardia empieza a prueba: las respuestas se escriben y se muestran, no se envían. Sigue con: shikigami telegram oncall cover <nombre>",
    gone: "Desconectado. La sesión de este ordenador se ha borrado y Telegram la ha cerrado.", kept: "Desconectado. La sesión de este ordenador se ha borrado, pero Telegram no confirmó que la cerrara. Ciérrala en Telegram, en Ajustes → Dispositivos.",
    stopped: "Ya no se cubre a nadie en Telegram.", usage: "uso: shikigami telegram connect | disconnect | read <chat>", signin: "Telegram no está conectado: shikigami telegram connect",
  },
};

export interface SetupDeps { login: typeof telegramLogin; logout: typeof telegramLogout; run?: CliRun; ask: (q: string) => string | null }
export async function telegramSetup(args: string[], flags: Map<string, string | true>, lang: Locale, env: NodeJS.ProcessEnv = process.env, d: SetupDeps = { login: telegramLogin, logout: telegramLogout, ask: (q) => prompt(q) }): Promise<void> {
  const w = words[lang], [op, chat] = args;
  if ((op === "connect" || op === "login") && args.length === 1) {
    const person = process.stdin.isTTY === true && env.CLAUDECODE === undefined;
    if (person) { console.error(w.risk); if (d.ask(w.go) === null) return; }
    await d.login(env, flags, lang);
    const { telegramDesk } = await import("../oncall-telegram.ts");
    telegramDesk(env, d.run).ready();
    return console.log(w.next);
  }
  if (op === "disconnect" && args.length === 1) {
    const { telegramDesk } = await import("../oncall-telegram.ts");
    // First of all nobody is answered any more. That must not keep the sign-in alive.
    let stopped = false;
    try { stopped = telegramDesk(env, d.run).disconnected(); } catch { /* the service stops without a sign-in */ }
    const { ended } = await d.logout(env);
    return console.log([ended ? w.gone : w.kept, ...(stopped ? [w.stopped] : [])].join("\n"));
  }
  if (op === "read" && args.length === 2 && TELEGRAM_CHAT_RE.test(chat!)) {
    const path = telegramSessionPath(env);
    if (path === null) throw Error(w.signin);
    // Of a group a session gets no more than on-call does.
    const r = telegramJson(await (d.run ?? telegramRunner(path))(chat!.startsWith("-") ? ["mine", chat!, "30"] : ["latest", chat!, "30"]));
    if (!r.ok) throw Error("Telegram: " + (r.error.subtype || r.error.type));
    return console.log(JSON.stringify(rowsOf(r.value).slice(0, 30).sort((a, b) => a.id - b.id).map((m) => ({ id: chat + "/" + m.id, time: new Date(m.date * 1000).toISOString(), from: m.sender.name ?? m.sender.id, ...(m.out ? { mine: true } : {}), text: m.text, ...(m.media ? { with: m.media } : {}) })), null, 1));
  }
  throw Error(w.usage);
}
