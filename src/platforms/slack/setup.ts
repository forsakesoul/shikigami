// `shikigami slack connect | disconnect | read`: what a person or a session does with Slack besides messages and on-call.
import type { Locale } from "../../i18n.ts";
import { createInterface } from "node:readline/promises";
import { hidden } from "../hidden.ts";
import type { Step } from "../step.ts";
import { SLACK_CHAT_RE, slackChatSource, slackRunner, slackTokenPath } from "./chat.ts";
import { APPS_PAGE, connectSlack, disconnectSlack, manifestLink, sayProblem } from "./connect.ts";
import { signInDeps, SlackSignIn } from "./signin.ts";

interface Words { steps(link: string): string; paste: string; done(name: string, team: string): string; live: string; plain: string; dropped: string; own: string; gone: string; kept: string; page: string; stopped: string; usage: string; signin: string }
export const slackTexts = (l: Locale) => ({ gone: words[l].gone, kept: words[l].kept });
const words: Record<Locale, Words> = {
  en: {
    steps: (link) => "1. Open this link. Choose your workspace and create the app. It is for you alone: do not distribute it.\n   " + link + "\n2. Install it to the workspace. If Slack asks you to send a request, wait until an admin has approved it, then go on here.\n3. On the page OAuth & Permissions, copy the User OAuth Token (xoxp-).\n4. For answers at once, also make a token on the page Basic Information, under App-Level Tokens, with the scope connections:write (xapp-). It can be added later.",
    paste: "Paste the token and press Return. It is not shown: ", done: (n, t) => "Connected as " + n + " in " + t + ".", live: "New messages arrive at once.", plain: "New messages are looked for about every ten seconds. With an App-Level Token they arrive at once: run connect again and paste it.", dropped: "This is another account than before, so its App-Level Token was deleted. To get messages at once, run connect again and paste the one of the new app.",
    own: "On-call starts on trial: replies are written and shown, not sent. Next: shikigami slack oncall cover <name>", gone: "Disconnected. The tokens on this computer are deleted, and Slack has ended the user token.", kept: "Disconnected. The tokens on this computer are deleted, but Slack did not confirm that it ended them. Delete the app there, so that they stop working.",
    page: "The Slack app itself, with its App-Level Token, is deleted here: " + APPS_PAGE, stopped: "Nobody is covered in Slack any more.", usage: "usage: shikigami slack connect [channels] | connect manual [channels] | connect link [channels] | connect user | connect app | disconnect | read <chat>", signin: "Slack is not connected: shikigami slack connect",
  },
  zh: {
    steps: (link) => "1. 打开这个链接，选你的工作区，创建应用。它只给你自己用，不要分发。\n   " + link + "\n2. 把应用安装到工作区。如果 Slack 让你提交申请，等管理员批准后回来继续。\n3. 在 OAuth & Permissions 页面复制 User OAuth Token（xoxp-）。\n4. 想即时收到消息，再到 Basic Information 页面的 App-Level Tokens 生成一个，权限选 connections:write（xapp-）。以后再加也行。",
    paste: "粘贴 token 后按回车，屏幕上不会显示：", done: (n, t) => "已连接：" + t + " 的 " + n + "。", live: "新消息会即时收到。", plain: "现在大约每十秒看一次新消息。加上 App-Level Token 就是即时的：再运行一次 connect 贴进来。", dropped: "这次换了账号，旧应用的 App-Level Token 已删除。想即时收到消息，再运行一次 connect，贴上新应用的。",
    own: "值班先试写：回复写好给你看，不发出去。下一步：shikigami slack oncall cover <名字>", gone: "已断开。这台电脑上的 token 已删除，Slack 也已作废用户 token。", kept: "已断开。这台电脑上的 token 已删除，但 Slack 没有确认作废。请到 Slack 里删掉这个应用，token 才会失效。",
    page: "Slack 应用本身和它的 App-Level Token 在这里删除：" + APPS_PAGE, stopped: "Slack 里已不再接管任何人。", usage: "用法：shikigami slack connect [channels] | connect manual [channels] | connect link [channels] | connect user | connect app | disconnect | read <会话>", signin: "还没有连接 Slack：shikigami slack connect",
  },
  ja: {
    steps: (link) => "1. このリンクを開き、ワークスペースを選んでアプリを作成します。自分専用です。配布しないでください。\n   " + link + "\n2. ワークスペースにインストールします。Slack で申請を求められたら、管理者の承認を待ってから続けてください。\n3. OAuth & Permissions ページで User OAuth Token（xoxp-）をコピーします。\n4. すぐに受信したい場合は、Basic Information ページの App-Level Tokens でスコープ connections:write のトークン（xapp-）も作成します。後からでも追加できます。",
    paste: "トークンを貼り付けて Return を押してください。画面には表示されません: ", done: (n, t) => t + " の " + n + " として接続しました。", live: "新しいメッセージはすぐに届きます。", plain: "新しいメッセージは約 10 秒ごとに確認します。App-Level Token を追加するとすぐに届きます: もう一度 connect を実行して貼り付けてください。", dropped: "前回と別のアカウントなので、以前の App-Level Token は削除しました。すぐに受信するには、もう一度 connect を実行して新しいアプリのものを貼り付けてください。",
    own: "当番は試し書きから始まります。返信は書いて表示するだけで、送信しません。次: shikigami slack oncall cover <名前>", gone: "切断しました。このコンピューターのトークンは削除され、Slack 側でもユーザートークンが無効になりました。", kept: "切断しました。このコンピューターのトークンは削除しましたが、Slack 側で無効になったか確認できません。Slack でアプリを削除して、トークンを無効にしてください。",
    page: "Slack アプリ本体と App-Level Token はここで削除します: " + APPS_PAGE, stopped: "Slack では誰にも対応していません。", usage: "使い方: shikigami slack connect [channels] | connect manual [channels] | connect link [channels] | connect user | connect app | disconnect | read <チャット>", signin: "Slack が未接続です: shikigami slack connect",
  },
  es: {
    steps: (link) => "1. Abre este enlace, elige tu espacio de trabajo y crea la app. Es solo para ti: no la distribuyas.\n   " + link + "\n2. Instálala en el espacio de trabajo. Si Slack te pide enviar una solicitud, espera a que un administrador la apruebe y sigue aquí.\n3. En la página OAuth & Permissions, copia el User OAuth Token (xoxp-).\n4. Para recibir los mensajes al instante, crea también un token en Basic Information, App-Level Tokens, con el permiso connections:write (xapp-). Se puede añadir más tarde.",
    paste: "Pega el token y pulsa Intro. No se muestra: ", done: (n, t) => "Conectado como " + n + " en " + t + ".", live: "Los mensajes nuevos llegan al instante.", plain: "Se buscan mensajes nuevos cada diez segundos más o menos. Con un App-Level Token llegan al instante: ejecuta connect otra vez y pégalo.", dropped: "Es otra cuenta, así que se borró el App-Level Token anterior. Para recibir los mensajes al instante, ejecuta connect otra vez y pega el de la app nueva.",
    own: "La guardia empieza a prueba: las respuestas se escriben y se muestran, no se envían. Sigue con: shikigami slack oncall cover <nombre>", gone: "Desconectado. Los tokens de este ordenador se han borrado y Slack ha anulado el token de usuario.", kept: "Desconectado. Los tokens de este ordenador se han borrado, pero Slack no confirmó que los anulara. Borra la app en Slack para que dejen de funcionar.",
    page: "La app de Slack y su App-Level Token se borran aquí: " + APPS_PAGE, stopped: "Ya no se cubre a nadie en Slack.", usage: "uso: shikigami slack connect [channels] | connect manual [channels] | connect link [channels] | connect user | connect app | disconnect | read <chat>", signin: "Slack no está conectado: shikigami slack connect",
  },
};

const asks: Record<Locale, { send: string; go: string; yes: RegExp; none: string; hand: string }> = {
  en: { send: "Paste this into any chat in Slack and send it; nobody else sees it. Choose Confirm, then type the code that Slack shows:", go: "Go on? [y/N] ", yes: /^y(es)?$/i, none: "Not connected.", hand: "To connect by hand: shikigami slack connect manual" },
  zh: { send: "把下面这条命令粘贴到 Slack 的任意聊天里发送，别人看不到。点「Confirm」，再输入 Slack 显示的验证码：", go: "继续？[y/N] ", yes: /^(y(es)?|是|继续)$/i, none: "没有连接。", hand: "想手动连接：shikigami slack connect manual" },
  ja: { send: "次のコマンドを Slack のどのチャットでも貼り付けて送信してください。ほかの人には見えません。「Confirm」を押し、表示されたコードを入力します:", go: "続けますか？ [y/N] ", yes: /^(y(es)?|はい)$/i, none: "接続していません。", hand: "手動で接続する場合: shikigami slack connect manual" },
  es: { send: "Pega esto en cualquier chat de Slack y envíalo; nadie más lo ve. Elige Confirm y escribe el código que muestra Slack:", go: "¿Seguir? [y/N] ", yes: /^(y(es)?|s[ií]?)$/i, none: "No se ha conectado.", hand: "Para conectar a mano: shikigami slack connect manual" },
};
/** The same steps as in the window of the app, in a terminal. True once it is connected. */
export async function walk(to: Pick<SlackSignIn, "step" | "stop" | "ending">, first: "start" | "wide", lang: Locale, ask: (question: string) => Promise<string>, say: (text: string) => void, wait: () => Promise<unknown> = () => Bun.sleep(1_000)): Promise<boolean> {
  const a = asks[lang];
  let s: Step = await to.step("", first, lang), said = "";
  try {
    while (!s.done) {
      const text = s.wrong ?? (s.next === "code" ? a.send : s.text);
      if (text !== said) say(said = text);
      if (s.next === "wait") { await wait(); s = await to.step("", "wait", lang); continue; }
      if (s.next === "code") {
        if (!s.wrong) say("\n   " + s.link!.copy + "\n");
        s = await to.step(await ask(s.ask![0]!.label + ": "), "code", lang);
        continue;
      }
      if (s.next === "agree" && a.yes.test((await ask(a.go)).trim())) { s = await to.step("", "agree", lang); continue; }
      say(s.next === "agree" ? a.none : s.next === "look" ? "" : a.hand);
      return false;
    }
    say(s.text);
    return true;
  } finally { to.stop(); await to.ending; }
}

/** connect [user|app|manual|channels]: a token comes through standard input. The answer is for a program with user or app, else for a person. */
export async function slackSetup(args: string[], lang: Locale, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch, input?: () => Promise<string>): Promise<void> {
  const w = words[lang], [op, what, ...more] = args;
  if (op === "connect" && what === "link" && (more.length === 0 || (more.length === 1 && more[0] === "channels"))) return console.log(manifestLink(more.length > 0));
  const hand = what === "manual" && (more.length === 0 || (more.length === 1 && more[0] === "channels"));
  if (op === "connect" && !input && process.stdin.isTTY === true && more.length === 0 && (what === undefined || what === "channels")) {
    const { slackDesk } = await import("../oncall-slack.ts"), rl = createInterface({ input: process.stdin, output: process.stderr });
    try {
      if (await walk(new SlackSignIn(env, () => slackDesk(env, fetchImpl).ready(), signInDeps(env, fetchImpl)), what === "channels" ? "wide" : "start", lang, (q) => rl.question(q), (t) => console.error(t))) return console.log(w.own);
      process.exitCode = 1;
      return;
    } finally { rl.close(); }
  }
  if (op === "connect" && (more.length === 0 || hand)) {
    const channels = what === "channels" || (hand && more.length > 0);
    // A token as an argument is in the shell's history and in the list of processes by now: it is refused, and not repeated.
    if (what !== undefined && what !== "user" && what !== "app" && !hand && !channels) throw Error(w.usage);
    const field = what === "user" || what === "app" ? what : undefined, person = field === undefined && process.stdin.isTTY === true && !input;
    if (person) console.error(w.steps(manifestLink(channels)));
    const r = await connectSlack(input ? await input() : person ? await hidden(w.paste) : await Bun.stdin.text(), env, field, fetchImpl, channels);
    if (!r.ok) {
      if (field) console.log(JSON.stringify({ ok: false, problem: r.problem, text: sayProblem(r, lang) })); else console.error(sayProblem(r, lang));
      process.exitCode = 1;
      return;
    }
    const { slackDesk } = await import("../oncall-slack.ts");
    slackDesk(env, fetchImpl).ready();
    if (field) return console.log(JSON.stringify({ ok: true, name: r.account.name, team: r.account.teamName, live: r.live, ...(r.dropped ? { dropped: true } : {}) }));
    return console.log([w.done(r.account.name, r.account.teamName), r.live ? w.live : r.dropped ? w.dropped : w.plain, w.own].join("\n"));
  }
  if (op === "disconnect" && what === undefined) {
    const { slackDesk } = await import("../oncall-slack.ts"), desk = slackDesk(env, fetchImpl);
    // First of all nobody is answered any more. That must not keep the tokens alive.
    let stopped = false;
    try { stopped = desk.disconnected(); } catch { /* the service stops without a token */ }
    const { revoked } = await disconnectSlack(env, fetchImpl);
    return console.log([revoked ? w.gone : w.kept, w.page, ...(stopped ? [w.stopped] : [])].join("\n"));
  }
  if (op === "read" && what !== undefined && SLACK_CHAT_RE.test(what) && more.length === 0) {
    const token = slackTokenPath(env);
    if (token === null) throw Error(w.signin);
    const r = await slackChatSource(slackRunner(token, fetchImpl)).listChat("user", what, new Date(Date.now() - 14 * 86_400_000).toISOString());
    if (!r.ok) throw Error("Slack: " + (r.error.subtype || r.error.type));
    return console.log(JSON.stringify(r.value.messages.slice(-30).map((m) => ({ id: m.message_id, time: new Date(Number((m as { time?: number }).time)).toISOString(), from: m.sender?.name ?? m.sender?.id, text: m.content })), null, 1));
  }
  throw Error(w.usage);
}
