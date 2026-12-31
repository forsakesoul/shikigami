// Two dedicated WeChats on one Mac (#299). wechat-use picks one with `--account` before the subcommand. Here a chat of
// the second account is written "<account>~<chat>", everywhere: coverage, people, watches and settings of the two stay
// apart by that alone. The first account, the one that was there before, keeps its plain ids. With one account nothing changes.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import type { Locale } from "../../i18n.ts";
import type { CliResult, CliRun } from "../types.ts";

/** alias: what the user calls it, or "". bundle: which copy of WeChat it is signed in to. */
export interface Account { id: string; alias: string; bundle: string }
/** The copy that wechat-use always had; a second one gets a number behind it. */
export const ORIGINAL = "com.tencent.xinWeChat419WechatUse";
const COPY = /^com\.tencent\.xinWeChat419WechatUse\d*$/;
export const ACCOUNT = "[A-Za-z][A-Za-z0-9_-]{4,40}";
const ID = new RegExp("^" + ACCOUNT + "$");

export const splitChat = (chat: string): { account: string; chat: string } => { const i = chat.indexOf("~"); return i < 0 ? { account: "", chat } : { account: chat.slice(0, i), chat: chat.slice(i + 1) }; };
export const joinChat = (account: string, chat: string): string => (account === "" || chat === "" ? chat : account + "~" + chat);
/** Runs everything in this account. The option goes before the subcommand. */
export const as = (run: CliRun, account: string): CliRun => (account === "" ? run : (args) => run(["--account", account, ...args]));

const when = (v: unknown): number => { const n = typeof v === "number" ? v : Number(v); return Number.isFinite(n) ? n : Date.parse(String(v)) || 0; };
/** From `wechat-use accounts --json`: who is signed in to each copy, the first copy first. It also lists those signed in before, and copies that are gone: `configured` says which count. Without that field, from an older wechat-use, the one seen last does. */
export function signedIn(value: unknown): Account[] {
  const rows = (value as { accounts?: unknown } | null)?.accounts, by = new Map<string, Account & { seen: number }>();
  const all = (Array.isArray(rows) ? rows : []) as Record<string, unknown>[], says = all.some((x) => typeof x?.configured === "boolean");
  for (const x of all) {
    if (says && x?.configured !== true) continue;
    if (typeof x?.bundle_id !== "string" || !COPY.test(x.bundle_id) || typeof x.wxid !== "string" || !ID.test(x.wxid)) continue;
    const seen = when(x.last_seen), old = by.get(x.bundle_id);
    if (!old || seen > old.seen) by.set(x.bundle_id, { id: x.wxid, alias: typeof x.alias === "string" ? x.alias.trim() : "", bundle: x.bundle_id, seen });
  }
  const list = [...by.values()].sort((a, b) => (a.bundle < b.bundle ? -1 : 1)).map(({ seen: _seen, ...a }) => a);
  return new Set(list.map((a) => a.id)).size === list.length ? list : [];
}
/** Whose chats have the plain ids: who was on call here first, else the first copy. */
export const firstOf = (list: readonly Account[], owner?: string): Account | undefined => list.find((a) => a.id === owner) ?? list.find((a) => a.bundle === ORIGINAL) ?? list[0];

function noted(file: string, key: string): unknown {
  if (!existsSync(file)) return undefined;
  try {
    const db = new Database(file, { readonly: true });
    try { const v = (db.query("select v from local where k=?").get(key) as { v: string } | null)?.v; return v ? JSON.parse(v) as unknown : undefined; } finally { db.close(); }
  } catch { return undefined; }
}
/** Who on-call was set up for, before there was a second one. */
export function ownerIn(file: string): string | undefined { const p = noted(file, "plan") as { owner?: unknown } | null | undefined; return typeof p?.owner === "string" ? p.owner : undefined; }
/** Where on-call notes who is the first, while there are two. */
export const FIRST = "account-first";
export function firstIn(file: string): string { const v = noted(file, FIRST); return typeof v === "string" ? v : ""; }

/** The accounts that have to be named. None where there is only one copy of WeChat. With a second copy that nobody signed in to
 * yet it is the one of the first: wechat-use wants it named from then on. */
export function toName(value: unknown): Account[] {
  const list = signedIn(value), rows = (value as { accounts?: unknown } | null)?.accounts;
  return list.length > 1 || (Array.isArray(rows) && rows.some((x) => typeof (x as Record<string, unknown> | null)?.configured === "boolean")) ? list : [];
}

const LOOK_MS = 30_000;
const looks = new WeakMap<CliRun, { at: number; list: Account[] }>();
/** The accounts on this Mac that have to be named (toName). */
export async function several(run: CliRun, now = Date.now()): Promise<Account[]> {
  const last = looks.get(run);
  if (last && now - last.at < LOOK_MS) return last.list;
  let list: Account[] = last?.list ?? [];
  try { const r = await run(["accounts", "--json"]); if (r.code === 0) list = toName(JSON.parse(r.stdout)); } catch { /* as before */ }
  looks.set(run, { at: now, list });
  return list;
}

export interface Told { code: string; message: string; instances: { account: string; alias: string; online: boolean }[] }
/** What wechat-use prints when it cannot tell which account, or that one is not there: the reason in words, and beside it a code and what it is about.
 * A copy that nobody ever signed in to has no account, and one that is closed has no pid. */
export function told(result: Pick<CliResult, "stdout">): Told | undefined {
  let x: { error?: unknown; error_code?: unknown; target?: { instances?: unknown } | null } | null;
  try { x = JSON.parse(result.stdout) as typeof x; } catch { return undefined; }
  if (typeof x?.error_code !== "string" || !x.error_code.startsWith("WXS-TARGET-")) return undefined;
  const some = x.target?.instances;
  return { code: x.error_code, message: typeof x.error === "string" ? x.error : "", instances: (Array.isArray(some) ? some as Record<string, unknown>[] : []).map((i) => ({ account: typeof i?.account === "string" ? i.account : "", alias: typeof i?.alias === "string" ? i.alias : "", online: i?.logged_in === true })) };
}

/** A second account has just been signed in: nothing was read or sent, and the call has to name one. */
export const unclear = (t: Told | undefined): t is Told => t?.code === "WXS-TARGET-AMBIGUOUS";
/** Forgets who was signed in, so that the next look asks again. */
export const lookAgain = (run: CliRun): void => { looks.delete(run); };

export const title = (a: { id: string; alias: string }): string => a.alias || a.id;
/** Said to a session. Another account is never taken instead. */
export const accountWords: Record<Locale, { which(list: readonly { id: string; alias: string; online?: boolean }[]): string; unknown(a: string): string; both: string }> = {
  en: { which: (l) => "two WeChat accounts are set up here, so nothing was sent. Ask the user which one, then give --account: " + listed(l, " (signed out)"), unknown: (a) => "there is no WeChat account " + a + " here. Nothing was sent. Do not take another one: ask the user", both: "the chat belongs to another account than --account says. Nothing was sent" },
  zh: { which: (l) => "这里配置了两个微信，没有发送。先问用户用哪个，再加 --account：" + listed(l, "（没登录）"), unknown: (a) => "这里没有微信账号 " + a + "，没有发送。不要换另一个账号，先问用户", both: "这个聊天不属于 --account 指定的账号，没有发送" },
  ja: { which: (l) => "WeChat のアカウントが 2 つあるため、送信していません。どちらを使うかユーザーに聞いてから --account を付けてください: " + listed(l, "（未ログイン）"), unknown: (a) => "WeChat アカウント " + a + " はありません。送信していません。別のアカウントに替えず、ユーザーに聞いてください", both: "このチャットは --account のアカウントのものではありません。送信していません" },
  es: { which: (l) => "aquí hay dos cuentas de WeChat, así que no se envió nada. Pregunta al usuario cuál y añade --account: " + listed(l, " (sin sesión)"), unknown: (a) => "aquí no hay ninguna cuenta de WeChat " + a + ". No se envió nada. No uses otra: pregunta al usuario", both: "el chat es de otra cuenta que la de --account. No se envió nada" },
};
const listed = (l: readonly { id: string; alias: string; online?: boolean }[], off: string) => l.map((a) => a.id + (a.alias ? " (" + a.alias + ")" : "") + (a.online === false ? off : "")).join(", ");
