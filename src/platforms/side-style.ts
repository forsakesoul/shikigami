// `shikigami wechat|dingtalk|slack oncall style`: what the user typed themselves there, as `shikigami lark style` has it.
// The promise of the other learning holds here too: no chat is read that the user has not named.
import { detectLang, type ChatApp } from "../i18n.ts";
import { messageTime } from "../wake.ts";
import type { LarkMessage } from "./lark/chat.ts";
import { friends } from "./lark/friends.ts";
import type { Target } from "./lark/oncall-policy.ts";
import type { Desk } from "./lark/oncall.ts";
import { appOf } from "./lark/people.ts";
import { styleCommand, type StyleSource } from "./lark/style.ts";
import { wroteHere } from "./oncall-gate.ts";

/** How an app reads. ours: did on-call write this? */
export interface StyleReads { isChat(id: string): boolean; past(chat: string, since: number, peer?: string): Promise<{ messages: LarkMessage[]; complete: boolean }>; ours(m: LarkMessage): boolean }

export function sideStyle(desk: Desk, main: Desk, reads: StyleReads, env: NodeJS.ProcessEnv = process.env): StyleSource {
  const app = desk.app as Exclude<ChatApp, "lark">, self = desk.plan().owner as string;
  const met = [...Object.values(desk.plan().targets as Record<string, Target>), ...desk.rooms().map((r) => r.target)];
  // Those named for learning, and those handed over. Of the rest nothing is read.
  const people = new Map([...met.filter((t) => t.scope === "person").map((t) => [t.chat, t.peer] as const), ...friends(main).filter((f) => !f.auto && appOf(f.key) === app).map((f) => [f.chat, f.peer ?? f.key.slice(app.length + 1)] as const)]);
  return {
    self, recorded: false, isChat: reads.isChat, usage: "shikigami " + app + " oncall style samples|stats [<chat> …] [--direct] [--days <1-90>] [--limit <n>]",
    kind: async (chat) => (people.has(chat) ? "direct" : "group"),
    direct: async () => ({ chats: [...people.keys()], more: false }),
    async read(chat, since) {
      const { messages, complete } = await reads.past(chat, since, people.get(chat));
      // The user's own account sent them all: what a program wrote is marked, so that nobody learns from it.
      return { complete, messages: messages.filter((m) => (messageTime(m) ?? 0) >= since).map((m) => (m.sender?.id === self && (reads.ours(m) || wroteHere(env, app, m.content ?? "")) ? { ...m, marked: true } : m)) };
    },
  };
}

export async function sideStyleCommand(source: StyleSource, args: readonly string[], env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const flags = new Map<string, string | true>(), rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const m = /^--(direct|days|limit)(?:=(.*))?$/.exec(args[i]!);
    if (m) flags.set(m[1]!, m[1] === "direct" ? true : m[2] ?? args[++i] ?? "");
    else if (args[i]!.startsWith("--")) throw Error("usage: " + source.usage);
    else rest.push(args[i]!);
  }
  console.log(JSON.stringify(await styleCommand(rest, flags, detectLang(), env, source, new Set()), null, 1));
}
