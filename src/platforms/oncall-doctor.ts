// `shikigami doctor` without the task worker: why on-call does not answer, and the command that helps. It looks and repairs nothing.
// What it prints is made to be pasted into an issue, so it has no name, no chat, no account and no error text of another program.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { version } from "../../package.json";
import { AI_NAME, choiceOf, findAis, firstOf, SERVED, type AiId, type FoundAi } from "../ai.ts";
import { APPS, type ChatApp, type Locale } from "../i18n.ts";
import { oldAi, troubleSaid } from "../ai-old.ts";
import { troubleIn } from "../run-trouble.ts";
import { friends } from "./lark/friends.ts";
import { learning, paused } from "./lark/know.ts";
import type { Desk } from "./lark/oncall.ts";
import { appOf } from "./lark/people.ts";
import { progress } from "./lark/sweep.ts";
import type { Paused } from "./lark/oncall-controls.ts";
import type { Standing } from "./oncall-apps.ts";
import { connectHelp } from "./oncall-any.ts";
import { attribution, rexServer, rexVersion, type RexServer } from "./rex-server.ts";
import { lookAtTools } from "../keep-tools.ts";
import { copySaid, shortSaid, type Short } from "../tool-needs.ts";
import { toolState } from "../tool-state.ts";

/** How each chat app is signed in to again. For WeChat there is no command. */
const SIGN_IN: Record<Exclude<ChatApp, "wechat">, string> = { lark: "shikigami lark login", dingtalk: "shikigami dingtalk connect", slack: "shikigami slack connect", telegram: "shikigami telegram connect", whatsapp: "shikigami whatsapp connect" };
const AI_SIGN_IN: Partial<Record<AiId, string>> = { codex: "codex login", claude: "claude auth login", opencode: "opencode auth login", pi: "pi" };
/** Codex signed in for Shikigami alone, beside a login that only Codex itself gets at (confined.ts). */
const OWN_CODEX = 'CODEX_HOME="${SHIKIGAMI_HOME:-$HOME/.shikigami}/oncall/codex" codex login';
const DAY = 864e5;

// Attribution is observable. Whether it caused a stall is not (#643).
const rexAdvice: Record<Locale, string> = {
  zh: "Rex 仍在式神名下。更新式神不会替换已运行的 Rex。先保存工作，等所有会话结束后再手动重启 Rex 服务，然后重新检查。仅凭这一项不能确定卡顿原因。",
  en: "Rex is still attributed to Shikigami. Updating Shikigami leaves that server running. Save your work, wait for all sessions to end, then restart the Rex server manually and check again. This alone does not explain a slowdown.",
  ja: "Rex は式神のプロセスとして扱われています。式神を更新しても起動中の Rex は変わりません。作業を保存し、すべてのセッションが終わってから Rex サーバーを手動で再起動して確認してください。これだけでは遅延の原因は分かりません。",
  es: "macOS sigue atribuyendo Rex a Shikigami. Al actualizar Shikigami, el servidor sigue en marcha. Guarda el trabajo y espera a que terminen todas las sesiones antes de reiniciar manualmente el servidor de Rex. Vuelve a comprobarlo. Este dato por sí solo no explica la lentitud.",
};

const words: Record<Locale, {
  run: string; ago: (s: number) => string; never: string; up: (when: string) => string; down: string; still: (when: string) => string; itself: string; starting: string; learning: (apps: string) => string;
  ready: string; signin: string; wechat: string; unclear: string; later: string; approval: string; unused: string; paused: string; nobody: string; trial: string;
  ai: (name: string) => string; noAi: string; getAi: string; gone: string; aiSignin: string; key: string; asleep: string; last: (why: string) => string; fine: string;
  rex: (version: string, since: string) => string; rexOwn: string; rexOther: (name: string) => string; rexSilent: string; wrong: string;
}> = {
  en: { run: "Run: ", ago: (s) => (s < 120 ? s + " s ago" : s < 7200 ? Math.round(s / 60) + " min ago" : Math.round(s / 3600) + " h ago"), never: "never",
    up: (w) => "On-call is running, last look for messages " + w, down: "On-call is not running, so nobody is answered", still: (w) => "On-call is running but gets nowhere, last look for messages " + w, itself: "It starts itself again after ten minutes without progress", starting: "On-call has just started and is looking for messages for the first time", learning: (a) => "Reading chats to know people is paused as well: " + a,
    ready: "signed in", signin: "not signed in, or not any more", wechat: "Open the WeChat that on-call works with and sign in", unclear: "gives no answer just now", later: "Try again in a few minutes", approval: "waits for an admin to approve it", unused: "signed in, on-call does not use it", paused: "paused", nobody: "covers no chat", trial: "drafts only, nothing is sent",
    ai: (n) => "AI: " + n, noAi: "No AI that can write replies", getAi: "Install Claude Code or Codex and sign in to it", gone: "not found on this computer", aiSignin: "not signed in", key: "has no key: the variable that its settings name is not set", asleep: "is not running, or has no model", last: (w) => "The latest reply: " + w, fine: "Nothing found that keeps on-call from answering.",
    rex: (v, s) => "Rex: server " + v + ", running since " + s, rexOwn: "macOS counts it as its own program", rexOther: (n) => "macOS counts it and what runs in it as part of " + n, rexSilent: "Rex: the server does not answer", wrong: "What went wrong last in the app:" },
  zh: { run: "运行：", ago: (s) => (s < 120 ? s + " 秒前" : s < 7200 ? Math.round(s / 60) + " 分钟前" : Math.round(s / 3600) + " 小时前"), never: "从来没有",
    up: (w) => "值班在运行，上次查消息：" + w, down: "值班没有在运行，现在不会替你回", still: (w) => "值班开着，但读消息卡住了，上次查消息：" + w, itself: "十分钟没有进展，它会自己重启", starting: "值班刚启动，正在第一次查消息", learning: (a) => "梳理也跟着暂停了：" + a,
    ready: "已登录", signin: "没有登录，或者登录过期了", wechat: "打开值班用的那个微信并登录", unclear: "现在问不到状态", later: "过几分钟再试", approval: "在等管理员批准", unused: "已登录，值班没有用它", paused: "已暂停", nobody: "没有接管任何聊天", trial: "只试写，不发出去",
    ai: (n) => "AI：" + n, noAi: "没有能写回复的 AI", getAi: "装好 Claude Code 或 Codex 并登录", gone: "这台电脑上没找到", aiSignin: "没有登录", key: "缺 key，它的设置里写的那个变量没有值", asleep: "没有在运行，或者没有模型", last: (w) => "最近一次写回复：" + w, fine: "没有发现会让值班不回的问题。",
    rex: (v, s) => "Rex：server " + v + "，从 " + s + " 开始运行", rexOwn: "macOS 把它算在自己名下", rexOther: (n) => "macOS 把它和里面的程序算在 " + n + " 名下", rexSilent: "Rex：server 没有响应", wrong: "App 里最近的出错：" },
  ja: { run: "実行: ", ago: (s) => (s < 120 ? s + " 秒前" : s < 7200 ? Math.round(s / 60) + " 分前" : Math.round(s / 3600) + " 時間前"), never: "なし",
    up: (w) => "当番は動いています。最後の確認: " + w, down: "当番が動いていないため、返信は行われません", still: (w) => "当番は動いていますが、読み取りが止まっています。最後の確認: " + w, itself: "10 分間進まなければ自動で再起動します", starting: "当番は起動したばかりで、最初の確認をしています", learning: (a) => "読み取りも一時停止中です: " + a,
    ready: "ログイン済み", signin: "ログインしていないか、期限が切れています", wechat: "当番が使う WeChat を開いてログインしてください", unclear: "今は状態を確認できません", later: "数分後にもう一度試してください", approval: "管理者の承認待ちです", unused: "ログイン済みですが、当番では使っていません", paused: "一時停止中", nobody: "担当しているチャットがありません", trial: "下書きだけで、送信しません",
    ai: (n) => "AI: " + n, noAi: "返信を書ける AI がありません", getAi: "Claude Code か Codex を入れてログインしてください", gone: "このパソコンに見つかりません", aiSignin: "ログインしていません", key: "キーがありません。設定で指定された変数が空です", asleep: "動いていないか、モデルがありません", last: (w) => "最近の返信: " + w, fine: "当番の返信を妨げる問題は見つかりませんでした。",
    rex: (v, s) => "Rex: サーバー " + v + "、起動 " + s, rexOwn: "macOS では独立したプログラムとして扱われています", rexOther: (n) => "macOS では中のプログラムも含めて " + n + " の一部として扱われています", rexSilent: "Rex: サーバーが応答しません", wrong: "アプリで最近起きたエラー:" },
  es: { run: "Ejecuta: ", ago: (s) => "hace " + (s < 120 ? s + " s" : s < 7200 ? Math.round(s / 60) + " min" : Math.round(s / 3600) + " h"), never: "nunca",
    up: (w) => "La guardia está en marcha, última consulta de mensajes: " + w, down: "La guardia no está en marcha, así que no se responde a nadie", still: (w) => "La guardia está en marcha pero no avanza, última consulta de mensajes: " + w, itself: "Se reinicia sola tras diez minutos sin avanzar", starting: "La guardia acaba de arrancar y hace su primera consulta", learning: (a) => "La lectura también está en pausa: " + a,
    ready: "sesión iniciada", signin: "sin sesión, o ya caducó", wechat: "Abre el WeChat que usa la guardia e inicia sesión", unclear: "no responde ahora mismo", later: "Prueba otra vez en unos minutos", approval: "espera la aprobación de un administrador", unused: "sesión iniciada, la guardia no la usa", paused: "en pausa", nobody: "no cubre ningún chat", trial: "solo borradores, no se envía nada",
    ai: (n) => "IA: " + n, noAi: "No hay ninguna IA que pueda escribir respuestas", getAi: "Instala Claude Code o Codex e inicia sesión", gone: "no está en este ordenador", aiSignin: "sin sesión iniciada", key: "no tiene clave: la variable que indican sus ajustes está vacía", asleep: "no está en marcha o no tiene modelo", last: (w) => "La última respuesta: " + w, fine: "No se ha encontrado nada que impida responder a la guardia.",
    rex: (v, s) => "Rex: servidor " + v + ", en marcha desde " + s, rexOwn: "macOS lo trata como un programa propio", rexOther: (n) => "macOS lo trata, con lo que corre en él, como parte de " + n, rexSilent: "Rex: el servidor no responde", wrong: "Los últimos errores en la app:" },
};

type Line = { mark: "✓" | "✗" | "·"; text: string; /** A command. */ run?: string; /** What to do where there is none. */ how?: string };
export interface Seen { running: boolean; apps: readonly ({ app: string; connected: boolean; unclear?: boolean } & Standing)[]; ais: readonly FoundAi[]; rex?: RexServer | "silent"; tools?: readonly Short[]; copies?: readonly string[]; now?: number; os?: string }

function aiLine(ais: readonly FoundAi[], l: Locale, env: NodeJS.ProcessEnv, windows: boolean): Line {
  const w = words[l], id = choiceOf(env)?.id ?? firstOf(ais)?.id ?? ais[0]?.id, ai = ais.find((x) => x.id === id);
  if (id === undefined) return { mark: "✗", text: w.noAi, how: w.getAi };
  const line = (why: string, more: Partial<Line>): Line => ({ mark: "✗", text: w.ai(AI_NAME[id]) + (l === "zh" ? "，" : ", ") + why, ...more });
  if (ai?.ready) return { mark: "✓", text: w.ai(AI_NAME[id]) };
  if (SERVED[id]) return line(w.asleep, {});
  if (!ai) return line(w.gone, { how: w.getAi });
  if (ai.why === "failed") return line(w.unclear, { how: w.later });
  if (id === "agy") return line(w.aiSignin, { how: { zh: "在式神的「设置 > AI 和回复」中登录 Antigravity CLI", en: "Sign in to Antigravity CLI in Settings > AI and replies", ja: "設定で Antigravity CLI にログインしてください", es: "Inicia sesión en Antigravity CLI en Ajustes" }[l] });
  return ai.why === "key" ? line(w.key, {}) : line(w.aiSignin, { run: windows && id === "codex" ? "shikigami oncall prepare" /* opens a window to sign in */ : ai.why === "keychain" ? OWN_CODEX : AI_SIGN_IN[id] });
}

/** The last errors in the log that the app keeps (app/desk/link/log.go): when, at what and the code. The reason after them stays there, as it may quote another program. */
export function appErrors(env: NodeJS.ProcessEnv, now = Date.now()): string[] {
  let text = "";
  try { text = readFileSync(join(env.SHIKIGAMI_HOME || join(env.HOME || homedir(), ".shikigami"), "oncall", "app.log"), "utf8"); } catch { return []; }
  return text.split("\n").flatMap((x) => { const m = /^(\d{4}-\d\d-\d\dT\S+) ([\w:.-]+) ([\w:.-]+)/.exec(x), at = Date.parse(m?.[1] ?? ""); return m && now - at < 7 * DAY ? [new Date(at).toLocaleString("sv-SE").slice(0, 16) + " " + m[2] + " " + m[3]] : []; }).slice(-5);
}

/** What was found, for the user to read or to paste, and whether on-call can answer. */
export function checkup(main: Desk, seen: Seen, l: Locale, env: NodeJS.ProcessEnv = process.env): { text: string; ok: boolean } {
  const w = words[l], now = seen.now ?? Date.now(), sep = l === "zh" ? "，" : ", ", out: Line[] = [];
  const last = main.get<number>("lastPoll"), when = last ? w.ago(Math.max(0, Math.round((now - last) / 1000))) : w.never;
  out.push(!seen.running ? { mark: "✗", text: w.down, run: "shikigami oncall prepare" } : main.isOnline() ? { mark: "✓", text: w.up(when) } : justStarted(main, now) ? { mark: "·", text: w.starting } : { mark: "✗", text: w.still(when), how: w.itself });
  const desks = [main, ...main.others].filter((d) => d.plan());
  for (const a of seen.apps) {
    const app = a.app as ChatApp, mine = desks.filter((d) => d.app === app), used = a.connected || mine.length > 0, name = APPS[app][l] + (l === "zh" ? "：" : ": ");
    if (!used && a.state !== "signin" && a.state !== "approval" && a.state !== "ready") continue;
    const bad = used ? "✗" : "·";
    if (a.unclear || a.state === "unclear") { out.push({ mark: bad, text: name + w.unclear, how: w.later }); continue; }
    if (a.state === "approval") { out.push({ mark: "·", text: name + w.approval }); continue; }
    if (a.state !== "ready") { out.push({ mark: bad, text: name + w.signin, ...(app === "wechat" ? { how: w.wechat } : { run: SIGN_IN[app] }) }); continue; }
    if (!used) { out.push({ mark: "·", text: name + w.unused, ...(app === "lark" ? { run: "shikigami oncall install" } : {}) }); continue; }
    const on = "shikigami " + (app === "lark" ? "" : app + " ") + "oncall ";
    const all = (is: (d: Desk) => boolean) => mine.length > 0 && mine.every(is);
    const state = all((d) => !!d.get<Paused | null>("paused")) ? { is: w.paused, run: "shikigami oncall resume" }
      : all((d) => d.status().coverage.mode === "standby") ? { is: w.nobody, run: on + "cover <name>" }
      : all((d) => d.trial()) ? { is: w.trial, run: on + "trial off" } : undefined;
    out.push(state ? { mark: "·", text: name + w.ready + sep + state.is, run: state.run } : { mark: "✓", text: name + w.ready });
  }
  const studied = desks.filter((d) => paused(main, d) && (learning(main).on || friends(main).some((f) => appOf(f.key) === d.app && !f.auto) || (d.app !== "lark" && progress(main, now, d.app)?.on))).map((d) => APPS[d.app][l]);
  if (studied.length > 0) out.push({ mark: "·", text: w.learning([...new Set(studied)].join(l === "zh" || l === "ja" ? "、" : ", ")), run: "shikigami oncall resume" });
  const none = desks.length === 0 && !seen.apps.some((a) => a.connected || a.state === "ready");
  out.push(aiLine(seen.ais, l, env, (seen.os ?? process.platform).startsWith("win32")));
  // Only while the chat still waits for the user: what went well since then is no trouble any more.
  const stuck = [main, ...main.others].flatMap((d) => d.rooms()).filter((r) => r.status === "review" && now - r.at < DAY).sort((a, b) => b.at - a.at)[0];
  const why = troubleIn({ trouble: stuck?.why });
  if (why && why !== "failed") out.push({ mark: "✗", text: w.last(troubleSaid(l, why, env)) + (why === "old" && oldAi(env)?.lacks ? " [" + oldAi(env)!.lacks!.join(" ") + "]" : "") });
  for (const x of seen.tools ?? []) out.push({ mark: x.why === "off" || x.why === "failed" ? "✗" : "·", text: shortSaid(x, l) });
  for (const x of seen.copies ?? []) out.push({ mark: "·", text: copySaid(x, l) });
  // Says nothing about on-call itself: for reports of a slow or stuck Mac (#643).
  if (seen.rex === "silent") out.push({ mark: "·", text: w.rexSilent });
  else if (seen.rex) {
    const { owner, since, version } = seen.rex, by = attribution(owner);
    const other = { en: "another program", zh: "其他程序", ja: "別のプログラム", es: "otro programa" };
    const label = by === "other" ? other[l] : by === "unknown" ? "?" : "shikigami";
    out.push({ mark: by === "self" ? "✓" : "·", text: w.rex(rexVersion(version) ?? "?", new Date(since).toLocaleString("sv-SE").slice(0, 16)) + sep + (by === "self" ? w.rexOwn : w.rexOther(label)) });
    if (by === "shikigami") out.push({ mark: "·", text: rexAdvice[l] });
  }
  const wrong = appErrors(env, now);
  const ok = !none && out.every((x) => x.mark !== "✗");
  return { ok, text: ["shikigami " + version + " · " + (seen.os ?? process.platform + " " + process.arch),
    ...out.flatMap((x) => [x.mark + " " + x.text, ...(x.run ? ["  " + w.run + x.run] : x.how ? ["  " + x.how] : [])]),
    ...(wrong.length > 0 ? ["· " + w.wrong, ...wrong.map((x) => "  " + x)] : []),
    ...(none ? [connectHelp(l)] : ok && out.every((x) => x.mark === "✓") ? [w.fine] : [])].join("\n") };
}

const START_MS = 90_000;
/** It runs, and has not looked for messages since: that takes a moment. */
const justStarted = (main: Desk, now: number): boolean => { const at = main.get<number>("started") ?? 0; return now - at < START_MS && (main.get<number>("lastPoll") ?? 0) < at; };
/** Whether it runs. After an update it is gone for some seconds: one that was there a moment ago is waited for. */
export async function runs(main: Desk, running: () => boolean, sleep: (ms: number) => Promise<void> = Bun.sleep): Promise<boolean> {
  for (let i = 0; i < 30 && !running() && Date.now() - (main.get<number>("heartbeat") ?? 0) < START_MS; i++) await sleep(500);
  return running();
}
export async function doctor(l: Locale): Promise<boolean> {
  const [{ Desk, receiverRunning }, { standings, withApps }] = await Promise.all([import("./lark/oncall.ts"), import("./oncall-apps.ts")]);
  const main = withApps(new Desk()), { text, ok } = checkup(main, { running: await runs(main, receiverRunning), apps: await standings(main), ais: findAis(process.env), rex: await rexServer(), tools: await lookAtTools(), copies: Object.keys(toolState().copies) }, l);
  console.log(text);
  return ok;
}
