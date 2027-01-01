// WeCom's messages, as far as WeCom itself passes them on to WeChat (its "WeChat plugin"), read through wechat-use. Only
// read: there is no way here to send, and WeCom's own app is never operated. WeCom restricts accounts that are.
import type { CliRun } from "../types.ts";

/** Why nothing could be read. */
export const TROUBLES = ["no_cli", "old", "closed", "busy", "shape", "failed"] as const;
export type Trouble = (typeof TROUBLES)[number];
export class Unread extends Error { constructor(readonly why: Trouble) { super(why); } }

export interface Chat { chat: string; name: string; /** Undefined where it cannot be told apart. */ group?: boolean; last: number }
export interface Row {
  id: string; at: number; from: string;
  /** Undefined: it does not say whether the user wrote it. */
  mine?: boolean;
  /** "text", or what else it is. "reminder": only that there is a message, since the company does not let it be read in WeChat. */
  kind: string;
  text: string; named?: boolean;
}
export interface Source {
  /** The WeChat account it is read from, and the chats, newest first. Null: nothing was ever passed on. */
  chats(since: number): Promise<{ account: string; chats: Chat[] } | { account: string; chats: null }>;
  /** Oldest first. more: there are older ones since then that were not read. */
  rows(chat: string, since: number): Promise<{ account: string; rows: Row[]; more: boolean }>;
}

export const CHAT_RE = /^[\w@:.+=-]{1,128}$/, ID_RE = /^[\w@:.+=-]{1,128}$/;
const PAGE = 100;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const clean = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\p{Cc}+/gu, (c) => (c.includes("\n") ? "\n" : " ")).trim().slice(0, max) : "");
const seconds = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v * 1000 : 0);

function why(text: string): Trouble {
  if (/receive_unavailable/.test(text)) return "busy";
  if (/unknown (?:sub)?command|unrecognized|invalid choice|未知(?:的)?(?:子)?命令|no such (?:sub)?command/i.test(text)) return "old";
  return /WXS-TARGET-OFFLINE|not logged in|未登录|wechat-use init|not running|未运行|live account/i.test(text) ? "closed" : "failed";
}
async function ask(run: CliRun, args: string[]): Promise<Record<string, unknown>> {
  const r = await run(args);
  if (r.code !== 0) throw new Unread(r.code === null ? "failed" : why(r.stderr + "\n" + r.stdout));
  let got: unknown;
  try { got = JSON.parse(r.stdout); } catch { throw new Unread("shape"); }
  if (!isObject(got) || got.v !== 1 || typeof got.account !== "string" || got.account === "") throw new Unread("shape");
  return got;
}

export function wecomSource(run: CliRun): Source {
  return {
    async chats(since) {
      const v = await ask(run, ["wecom", "chats", "--since", String(Math.floor(since / 1000)), "-n", String(PAGE), "--json"]), account = v.account as string;
      if (v.state === "none") return { account, chats: null };
      if (v.state !== "ok" || !Array.isArray(v.chats)) throw new Unread("shape");
      return { account, chats: v.chats.filter(isObject).flatMap((c): Chat[] => (typeof c.chat === "string" && CHAT_RE.test(c.chat) && !c.chat.startsWith("-")
        ? [{ chat: c.chat, name: clean(c.name, 80).replace(/\n/g, " ") || c.chat, ...(c.kind === "group" ? { group: true } : c.kind === "direct" ? { group: false } : {}), last: seconds(c.last_at) }] : [])) };
    },
    async rows(chat, since) {
      if (!CHAT_RE.test(chat) || chat.startsWith("-")) throw new Unread("shape");
      const v = await ask(run, ["wecom", "history", chat, "--since", String(Math.floor(since / 1000)), "-n", String(PAGE), "--json"]);
      if ((v.chat !== undefined && v.chat !== chat) || !Array.isArray(v.rows)) throw new Unread("shape");
      const rows = v.rows.filter(isObject).flatMap((x): Row[] => {
        const at = seconds(x.at), sender = isObject(x.sender) ? x.sender.name : x.sender;
        const card = isObject(x.card) ? x.card : x;
        // Keep only a display preview. Never follow a URL or expose raw card markup.
        const text = x.kind === "link"
          ? [x.text, card.title].map((v) => clean(v, 500)).find((v) => v && !/^(?:<|[a-z][\w+.-]*:\/\/)/i.test(v)) ?? ""
          : clean(x.text, 4_000);
        if (typeof x.id !== "string" || !ID_RE.test(x.id) || at === 0) return [];
        return [{ id: x.id, at, from: clean(sender, 60).replace(/\n/g, " "), ...(typeof x.self === "boolean" ? { mine: x.self } : {}), kind: typeof x.kind === "string" ? x.kind : "other", text, ...(typeof x.mentions_me === "boolean" ? { named: x.mentions_me } : {}) }];
      });
      return { account: v.account as string, rows: rows.reverse().sort((a, b) => a.at - b.at), more: v.more === true };
    },
  };
}
