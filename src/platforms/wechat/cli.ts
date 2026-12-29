// `shikigami wechat …`: message wake for WeChat on the shared command layer (src/wake-cli.ts).
import { APPS, detectLang, type Locale } from "../../i18n.ts";
import { sendMessages } from "../../i18n-send.ts";
import { marksOf, noMark, outgoing } from "../../mark.ts";
import { wakeMessages } from "../../i18n-wake.ts";
import { WAKE_SPEC, wakeCommand, wakeCommands, type Sent, type WakeCli } from "../../wake-cli.ts";
import { cliRunner } from "../run.ts";
import type { Goes } from "../oncall-gate.ts";
import { closedSessions } from "../side-faults.ts";
import type { CliRun } from "../types.ts";
import { WECHAT_CHAT, WECHAT_CHAT_RE, WECHAT_SELF, history, isObject, json, wechatCliPath } from "./chat.ts";

/** `send` arguments as wechat-use takes them: --text/--recipient or positional TEXT RECIPIENT. */
function target(args: string[]): { text: string; recipient: string; at: number } | null {
  const value = (flag: string) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
  const positional: string[] = [], places: number[] = [];
  const takesValue = new Set(["--text", "--recipient", "--pid", "--wxid", "--bootstrap-timeout", "--bundle-id", "--account", "--mention", "--image", "--file", "--request-id"]);
  for (let i = 0; i < args.length; i++) {
    if (takesValue.has(args[i]!)) { i++; continue; }
    if (!args[i]!.startsWith("--")) { positional.push(args[i]!); places.push(i); }
  }
  const joined = args.findIndex((a) => a.startsWith("--text=")), flag = args.indexOf("--text"), at = flag >= 0 ? flag + 1 : joined >= 0 ? joined : places[0] ?? -1;
  const text = value("--text") ?? (joined >= 0 ? args[joined]!.slice(7) : positional[0]);
  const recipient = value("--recipient") ?? value("--wxid") ?? positional[1];
  return text !== undefined && recipient !== undefined ? { text, recipient, at } : null;
}

/** Where a send goes, asked of wechat-use itself: a nickname can look like an id. */
export async function goes(run: CliRun, _kind: "send" | "reply", args: readonly string[]): Promise<Goes> {
  const t = target([...args]), files = args.flatMap((a, i) => (a === "--image" || a === "--file" ? ["[" + String(args[i + 1]).split("/").pop() + "]"] : /^--(?:image|file)=/.test(a) ? ["[" + a.split("/").pop() + "]"] : []));
  const look = ["send", ...args, "--dry-run", "--json"]; // nothing goes out
  const r = json(await run(look)), to = r.ok && isObject(r.value) ? r.value.resolved_wxid : undefined;
  return { ...(typeof to === "string" && WECHAT_CHAT_RE.test(to) ? { chat: to } : {}), ...(t ? { name: t.recipient } : {}), text: [t?.text ?? "", ...files].filter((x) => x !== "").join("\n") };
}

/**
 * wechat-use sends in the background and reports no message id, so find it: `sent --in` gives the chat id,
 * then that chat's history gives our row with the same text.
 */
export async function send(run: CliRun, kind: "send" | "reply", args: string[], lang: Locale = detectLang()): Promise<Sent | null> {
  const T = sendMessages(lang);
  if (kind === "reply") { console.error(T.wechatReply); return null; }
  const given = target(args);
  let t = given;
  if (given !== null) {
    // A name is looked up only when there is an exception that it could be.
    const m = marksOf(), special = Object.keys(m.chats).some((k) => WECHAT_CHAT_RE.test(k)) || Object.keys(m.people).some((k) => k.startsWith("wechat:"));
    const id = args.includes("--wxid") ? args[args.indexOf("--wxid") + 1] : special ? await chatOf(run, given.recipient, "") ?? undefined : undefined;
    t = { ...given, text: outgoing(given.text, { chat: id, person: id === undefined || id.endsWith("@chatroom") ? undefined : "wechat:" + id }) };
    args = args.map((a, i) => (i !== given.at ? a : a.startsWith("--text=") ? "--text=" + t!.text : t!.text));
  } else if (marksOf().on) console.error("shikigami wechat: " + noMark[lang]);
  const started = Math.floor(Date.now() / 1000) - 5;
  const result = await run(["send", ...args, "--json"]);
  process.stdout.write(result.stdout);
  if (result.stderr !== "") process.stderr.write(result.stderr);
  let out: Record<string, unknown> = {};
  try {
    const v = JSON.parse(result.stdout);
    if (isObject(v)) out = v;
  } catch { /* no JSON: decided by the exit code alone */ }
  // "submitted_unconfirmed" exits non-zero, yet the message usually went out (filehelper always ends here).
  // Look for it in history like a confirmed send; it is never sent again either way.
  const submitted = out.submitted === true || out.sent === true;
  if (result.code !== 0 && !submitted) { console.error(T.failed("wechat-use", "")); process.exitCode = result.code ?? 1; return null; }
  if (args.includes("--dry-run") || t === null) return null;
  let resolved: string | null = null;
  const diagnostic = isObject(out.diagnostic) ? out.diagnostic : {};
  for (const v of [out.resolved_wxid, out.wxid, out.chat_id, diagnostic.wxid]) {
    if (typeof v === "string" && WECHAT_CHAT_RE.test(v)) { resolved = v; break; }
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    // A nickname can look like an id ("backend"): only trust what wechat-use resolved.
    const chat = resolved ?? (await chatOf(run, t.recipient, t.text));
    if (chat === null) continue;
    const h = await history(run, chat, started);
    if (!h.ok) continue;
    const mine = h.value.messages.filter((m) => m.sender?.id === WECHAT_SELF && String(m.content).trim() === t.text.trim()).pop();
    if (mine !== undefined) {
      if (result.code !== 0) { console.error(T.wechatFound); process.exitCode = 0; }
      return { id: String(mine.message_id), chat, as: "user", position: Number(mine.message_position), thread: null };
    }
  }
  if (result.code !== 0) process.exitCode = result.code ?? 1;
  console.error(T.wechatLost);
  return null;
}

async function chatOf(run: CliRun, recipient: string, text: string): Promise<string | null> {
  const r = json(await run(["sent", "--in", recipient, "--since", "10 minutes ago", "--json", "-n", "20", "--no-images"]));
  if (!r.ok || !Array.isArray(r.value)) return null;
  const row = r.value.filter(isObject).filter((x) => String(x.text ?? "").trim() === text.trim()).pop() ?? r.value.filter(isObject).pop();
  return row !== undefined && typeof row.chat_id === "string" && WECHAT_CHAT_RE.test(row.chat_id) ? row.chat_id : null;
}

export const WECHAT_SPEC = WAKE_SPEC;

export function wechatWake(lang: Locale): WakeCli {
  return {
    platform: WECHAT_CHAT,
    L: wakeMessages(lang, {
      id: "wechat", name: APPS.wechat, cli: "wechat-use",
      install: { en: "set OCS_WECHAT_CLI, or install wechat-use and run wechat-use init", zh: "设置 OCS_WECHAT_CLI，或安装 wechat-use 后运行 wechat-use init", ja: "OCS_WECHAT_CLI を設定するか、wechat-use をインストールして wechat-use init を実行してください", es: "define OCS_WECHAT_CLI, o instala wechat-use y ejecuta wechat-use init" },
      login: { en: "wechat-use doctor", zh: "wechat-use doctor", ja: "wechat-use doctor", es: "wechat-use doctor" },
      idHint: { en: "a WeChat message id (server_id)", zh: "微信消息号（server_id）", ja: "WeChat のメッセージ ID（server_id）", es: "un identificador de mensaje de WeChat (server_id)" },
      passThrough: "wechat-use send", answer: "send",
    }),
    binary: wechatCliPath,
    runner: (bin, env) => cliRunner(bin, env, 120_000),
    selfIds: async () => ({ user: WECHAT_SELF }),
    may: async ({ env, ...c }) => (await import("../oncall-gate.ts")).gate({ ...c, P: WECHAT_CHAT, lang, me: async () => [WECHAT_SELF] }, env),
    ...closedSessions("wechat", lang),
    send: (run, kind, args) => send(run, kind, args, lang),
  };
}

export async function cmdWechat(parsed: { positional: string[]; flags: Map<string, string | true> }, lang: Locale, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  if (parsed.positional[0] === "oncall" && parsed.flags.size === 0) return (await import("../oncall-wechat.ts")).wechatOncall(parsed.positional.slice(1), (explicit) => { const cli = wechatWake(lang); return wakeCommands(cli).resolveOwner(explicit, cli.L, env); });
  return wakeCommand(wechatWake(lang), parsed, env);
}