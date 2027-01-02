// Platform registry: the only place core code learns which platforms exist (docs/platforms.md).
import type { Config } from "../policy.ts";
import type { Locale } from "../i18n.ts";
import type { ChatPlatform, CliRun, TaskPlatform } from "./types.ts";
import { LARK_CHAT } from "./lark/chat.ts";
import { User as LarkTasks, LARK_CHAT_RE } from "./lark/tasks.ts";
import { DINGTALK_CHAT, DINGTALK_CHAT_RE } from "./dingtalk/chat.ts";
import { DingTalkTasks } from "./dingtalk/tasks.ts";
import { WECHAT_CHAT } from "./wechat/chat.ts";
import { SLACK_CHAT } from "./slack/chat.ts";
import { TELEGRAM_CHAT } from "./telegram/chat.ts";
import { WHATSAPP_CHAT } from "./whatsapp/chat.ts";
import { MAIL_CHAT } from "./mail/chat.ts";
import { XDM } from "./xdm/chat.ts";
import { X_CHAT } from "./x/chat.ts";

/** The program WhatsApp is read with, for src/recommended.ts. */
export { install as installWacli, cannot as noWacli, usable as usableWacli } from "./whatsapp/install.ts";

export { aimOf, asks, isQuestion, nods } from "./said.ts";
export { isAck, saysNothing } from "./acks.ts";

/** What a session is told of the people whom a message names, for a chat app that the people page knows: who is on leave, and how to speak of them. */
export async function spokenOf(platform: string, env: NodeJS.ProcessEnv) {
  const [{ awayLines }, { pronounLine }, { appNamed }, { decidesBeside }] = await Promise.all([import("./lark/away.ts"), import("./lark/pronoun.ts"), import("./lark/people.ts"), import("./side-decides.ts")]), app = appNamed(platform);
  return app && ((text: string, told: readonly string[], lang: Locale, chat: string) => {
    const away = awayLines(env, app, text, [], told, lang), called = pronounLine(env, app, text, [], told, lang), decides = decidesBeside(env, app, chat, told, lang);
    return { lines: [...away.lines, ...called.lines, ...decides.lines], tells: [...away.tells, ...called.tells, ...decides.tells] };
  });
}

/** `shikigami backup`: the copies on this computer, and going back to one. */
export async function backup(args: string[], lang: Locale): Promise<number> {
  const [{ backupCommand, deskAnyway, fileCommand }, { Desk }, { withApps }, { ownTerminal }, { hidden }] = await Promise.all([import("./oncall-backup.ts"), import("./lark/oncall.ts"), import("./oncall-apps.ts"), import("./lark/own-terminal.ts"), import("./hidden.ts")]);
  const open = () => withApps(deskAnyway(() => new Desk())), io = { person: ownTerminal(), ask: (q: string) => prompt(q), hidden, say: (s: string) => console.log(s) };
  return args[0] === "save" || args[0] === "open" ? fileCommand(open, args, lang, io) : backupCommand(open, args, lang, io);
}

/** `shikigami doctor` where the task worker is not set up: why on-call does not answer. True when nothing keeps it from that. */
export const onCallDoctor = async (lang: Locale): Promise<boolean> => (await import("./oncall-doctor.ts")).doctor(lang);

/** What the Mac app shows while on-call does not answer it. */
export const onCallCheckup = async (): Promise<never> => (await import("./oncall-checkup.ts")).cmdCheckup();

export type PlatformId = "lark" | "dingtalk" | "wechat" | "slack" | "telegram" | "whatsapp" | "mail" | "x" | "xdm";

/** `platform` in config.json; Lark when absent (configurations written before there was a choice). */
export function platformId(cfg: Pick<Config, "platform">): string {
  return cfg.platform ?? "lark";
}

const taskPlatforms: Record<string, (cfg: Config) => TaskPlatform> = {
  lark: (cfg) => new LarkTasks(cfg),
  dingtalk: (cfg) => new DingTalkTasks(cfg),
};

/** Register a task platform. Built-in platforms register themselves at the bottom of this file. */
export function registerTaskPlatform(id: string, create: (cfg: Config) => TaskPlatform) {
  taskPlatforms[id] = create;
}

const chatIds: Record<string, RegExp> = { lark: LARK_CHAT_RE, dingtalk: DINGTALK_CHAT_RE };

/** Whether `id` is a chat id of `platform`, without signing in (the executor checks approved external sends with it). */
export function isChatIdOf(platform: string, id: string): boolean {
  return chatIds[platform]?.test(id) === true;
}

const chatPlatforms: Record<string, ChatPlatform> = {};
const builtIn = (): Record<string, ChatPlatform> => ({ lark: LARK_CHAT, dingtalk: DINGTALK_CHAT, wechat: WECHAT_CHAT, slack: SLACK_CHAT, telegram: TELEGRAM_CHAT, whatsapp: WHATSAPP_CHAT, mail: MAIL_CHAT, x: X_CHAT, xdm: XDM });

export function registerChatPlatform(platform: ChatPlatform) {
  chatPlatforms[platform.id] = platform;
}

/** The message side of a platform, for `shikigami <platform> …` and its poller. */
export function chatPlatform(id: string): ChatPlatform {
  const platform = chatPlatforms[id] ?? builtIn()[id];
  if (!platform) throw Error("Unknown chat platform: " + id);
  return platform;
}

export function chatPlatformIds(): string[] {
  return [...new Set([...Object.keys(builtIn()), ...Object.keys(chatPlatforms)])];
}

/** A platform's `shikigami <id> …` command: its flags and entry point. Loaded on demand. */
export interface PlatformCommand {
  spec: { value: readonly string[]; bool: readonly string[] };
  run(parsed: { positional: string[]; flags: Map<string, string | true> }, lang: Locale): Promise<void>;
  /** What `--help` prints; `words` are the subcommands before it. */
  help(words: string[], lang: Locale): string;
}

const WECHAT_ONCALL: Record<Locale, string> = {
  en: "status | cover <name> | cover group <name> | cover all | take back [<name>] | note <chat> <text> | followup … | away …",
  zh: "status | cover <名字> | cover group <群名> | cover all | take back [<名字>] | note <会话> <内容> | followup … | away …",
  ja: "status | cover <名前> | cover group <グループ名> | cover all | take back [<名前>] | note <チャット> <内容> | followup … | away …",
  es: "status | cover <nombre> | cover group <nombre> | cover all | take back [<nombre>] | note <chat> <texto> | followup … | away …",
};
const WHATSAPP_ONCALL = Object.fromEntries(Object.entries(WECHAT_ONCALL).map(([l, s]) => [l, s.replace("] | note", "] | trial [on|off] | note")])) as Record<Locale, string>;
/** Direct chats only, so far. */
const DIRECT_ONCALL: Record<Locale, string> = {
  en: "status | cover <name> | cover all | take back [<name>] | trial [on|off] | note <chat> <text> | followup … | away …",
  zh: "status | cover <名字> | cover all | take back [<名字>] | trial [on|off] | note <会话> <内容> | followup … | away …",
  ja: "status | cover <名前> | cover all | take back [<名前>] | trial [on|off] | note <チャット> <内容> | followup … | away …",
  es: "status | cover <nombre> | cover all | take back [<nombre>] | trial [on|off] | note <chat> <texto> | followup … | away …",
};
/** How `shikigami plugin run` asks the user for their yes (src/plugins.ts): over Lark on-call. */
export const pluginConsent = async () => (await import("./lark/plugin-consent.ts")).pluginConsent();

/** `shikigami who <name>`: whom a session is about to write to. */
export const who = async (args: readonly string[], lang: Locale): Promise<number> => {
  const [{ cmdWho }, { whoAmI }] = await Promise.all([import("./who.ts"), import("../wake-cli.ts")]);
  return cmdWho(args, lang, chatPlatform, () => whoAmI(process.env));
};

/** What `--check` finds out beside Lark, where nothing goes out: the text, and what is noted about whoever it goes to. */
export async function wouldGo(platform: ChatPlatform, run: CliRun, kind: "send" | "reply", args: readonly string[], me: readonly string[], env: NodeJS.ProcessEnv, lang: Locale): Promise<{ text: string; about: string[] }> {
  const [{ goesTo }, { recipientLines }] = await Promise.all([import("./oncall-gate.ts"), import("./who.ts")]), to = await goesTo(platform.id as Parameters<typeof goesTo>[0], run, kind, args);
  return { text: to.text, about: recipientLines(env, platform, to, me, lang) };
}

/** How `shikigami open` gets to the session of a covered chat by the chat's name (src/cli.ts). */
export const openChat = async (...a: Parameters<typeof import("./oncall-open.ts").openChat>) => (await import("./oncall-open.ts")).openChat(...a);

const commands: Record<string, () => Promise<PlatformCommand>> = {
  lark: async () => {
    const m = await import("./lark/cli.ts");
    return { spec: m.LARK_SPEC, run: m.cmdLark, help: m.larkHelp };
  },
  dingtalk: async () => {
    const m = await import("./dingtalk/cli.ts");
    return { spec: m.DINGTALK_SPEC, run: m.cmdDingtalk, help: (_, lang) => m.dingtalkWake(lang).L.usage + "\n       shikigami dingtalk oncall " + DIRECT_ONCALL[lang] };
  },
  wechat: async () => {
    const m = await import("./wechat/cli.ts");
    return { spec: m.WECHAT_SPEC, run: m.cmdWechat, help: (_, lang) => m.wechatWake(lang).L.usage + "\n       shikigami wechat oncall " + WECHAT_ONCALL[lang] };
  },
  slack: async () => {
    const m = await import("./slack/cli.ts");
    return { spec: m.SLACK_SPEC, run: m.cmdSlack, help: (_, lang) => m.slackWake(lang).L.usage + "\n       shikigami slack connect | disconnect | read <D…>\n       shikigami slack oncall " + DIRECT_ONCALL[lang] };
  },
  telegram: async () => {
    const m = await import("./telegram/cli.ts");
    return { spec: m.TELEGRAM_SPEC, run: m.cmdTelegram, help: (_, lang) => m.telegramWake(lang).L.usage + "\n       shikigami telegram connect | disconnect | read <chat>\n       shikigami telegram oncall " + DIRECT_ONCALL[lang] };
  },
  whatsapp: async () => {
    const m = await import("./whatsapp/cli.ts");
    return { spec: m.WHATSAPP_SPEC, run: m.cmdWhatsapp, help: (_, lang) => m.whatsappWake(lang).L.usage + "\n       shikigami whatsapp connect | disconnect | chats [<name>] | read <chat>\n       shikigami whatsapp oncall " + WHATSAPP_ONCALL[lang] };
  },
  mail: async () => {
    const m = await import("./mail/cli.ts");
    return { spec: m.MAIL_SPEC, run: m.cmdMail, help: (_, lang) => m.mailWake(lang).L.usage };
  },
  xdm: async () => {
    const m = await import("./xdm/cli.ts");
    return { spec: m.XDM_SPEC, run: m.cmdDM, help: (_, lang) => m.dmWake(lang).L.usage };
  },
  x: async () => {
    const m = await import("./x/cli.ts");
    return { spec: m.X_SPEC, run: m.cmdX, help: (_, lang) => m.xWake(lang).L.usage };
  },
  // Only looked at by hand: no wake, no poller, nothing is sent.
  xiaohongshu: async () => {
    const [m, { XIAOHONGSHU }] = await Promise.all([import("./check.ts"), import("./xiaohongshu/site.ts")]);
    return { spec: m.CHECK_SPEC, run: (parsed, lang) => m.cmdCheck(XIAOHONGSHU, parsed, lang), help: (_, lang) => m.checkTexts[lang].usage("xiaohongshu") };
  },
  // A bot in groups of strangers: drafts, and the user sends.
  front: async () => {
    const [m, { frontTexts }] = await Promise.all([import("../front/cli.ts"), import("../front/words.ts")]);
    return { spec: m.FRONT_SPEC, run: (parsed, lang) => m.cmdFront(parsed, lang), help: (_, lang) => frontTexts[lang].usage };
  },
  // Read from WeChat and drafted for; nothing is sent.
  wecom: async () => {
    const [m, { wecomTexts }, { ownWecom }] = await Promise.all([import("./wecom/cli.ts"), import("./wecom/words.ts"), import("./oncall-wecom.ts")]);
    return { spec: m.WECOM_SPEC, run: (parsed, lang) => m.cmdWecom(parsed, lang, ownWecom()), help: (_, lang) => wecomTexts(lang).usage };
  },
  douyin: async () => {
    const [m, { DOUYIN }] = await Promise.all([import("./check.ts"), import("./douyin/site.ts")]);
    return { spec: m.CHECK_SPEC, run: (parsed, lang) => m.cmdCheck(DOUYIN, parsed, lang), help: (_, lang) => m.checkTexts[lang].usage("douyin") };
  },
};

export function platformCommand(id: string): (() => Promise<PlatformCommand>) | undefined {
  return Object.hasOwn(commands, id) ? commands[id] : undefined;
}

export function createTaskPlatform(cfg: Config): TaskPlatform {
  const create = taskPlatforms[platformId(cfg)];
  if (!create) throw Error("Unknown platform: " + platformId(cfg) + " (known: " + Object.keys(taskPlatforms).join(", ") + ")");
  const api = create(cfg);
  if (!api.capabilities.tasks) throw Error("Platform " + api.id + " has no tasks; it supports message wake only");
  return api;
}
export { rexCheck } from "./rex-server.ts";
export { observeRex, rexWithCpu } from "./rex-observe.ts";
