// The one way in which Shikigami speaks to the user by itself. Whether that is a banner on the Mac, a line in its
// Notification Center or a message in Lark is decided here and nowhere else (test/notify.test.ts looks for others).
// The service, a command of a session and the Mac app's child all come here, so everything is kept in the store: the
// app shows it and says that it did (oncall-notices.ts). Without that word it counts as not shown.
import { randomUUID } from "node:crypto";
import type { Desk } from "./oncall.ts";
import { withoutIds } from "./no-ids.ts";

/** decide: waits for the user's word. fault: something broke. fyi: nothing to do. */
export type Tier = "decide" | "fault" | "fyi";
/** What a click opens. */
export type Where = { page?: "home" | "chats" | "daily" | "douyin" | "wecom" | "front" | "dates" | "handover" | "memory" | "settings"; ask?: string; /** Of the daily reports. */ day?: string; chat?: string; app?: Desk["app"]; session?: string; /** A tab of Rex. */ block?: string };
export type Notice = {
  id: string; tier: Tier; at: number; to: "mac" | "lark";
  /** Empty for a request: the app's side writes that in the app's language. */
  title: string; text: string;
  /** What the Mac says below the title, if that is not the text for Lark. */
  body?: string;
  open: Where; who?: string; group?: string;
  /** Given to the app, and what became of it there. */
  sent?: number; shown?: number; failed?: string;
  /** The user has clicked it, or it is one of those that one notification lists. */
  seen?: true; merged?: true;
  /** No longer so: it is taken off the screen. */
  over?: true;
  /** Went to Lark, or was tried there. */
  larked?: number; tries?: number; tried?: number;
};
/** island: at the top of the screen for as long as it waits, for what cannot go on without the user. */
export type How = "island" | "banner" | "list" | "off";
export type Choice = Record<Tier, How> & { /** The island stays also while nothing waits. */ steady: boolean; /** Away from the Mac, requests and faults go to Lark. */ lark: boolean; /** Quiet from this hour to that one; the same twice is never. */ from: number; to: number };
const USUAL: Choice = { decide: "island", fault: "island", fyi: "list", steady: true, lark: true, from: 23, to: 8 };
export const choice = (desk: Desk): Choice => { const c = { ...USUAL, ...desk.get<Partial<Choice> | null>("notify") }; return desk.plan() ? c : { ...c, lark: false }; };
/** Away from the Mac, does what cannot wait go to a chat? Without Lark that is the user's own chat in another app (own-chat.ts). */
export const awayOn = (desk: Desk): boolean => desk.get<Partial<Choice> | null>("notify")?.lark !== false;
/** Changes one of them; false for nonsense. */
export function choose(desk: Desk, what: string, value: string): boolean {
  const hour = /^(?:1?\d|2[0-3])$/.test(value) ? Number(value) : undefined;
  const next = (what === "decide" || what === "fault" || what === "fyi") && (value === "banner" || value === "list" || value === "off" || (value === "island" && what !== "fyi")) ? value
    : (what === "lark" || what === "steady") && (value === "on" || value === "off") ? value === "on" : what === "from" || what === "to" ? hour : undefined;
  if (next === undefined) return false;
  desk.set("notify", { ...desk.get<object | null>("notify"), [what]: next });
  return true;
}
/** What can wait does not ring now. */
export function asleep(at: number, desk?: Desk): boolean {
  const { from, to } = desk ? choice(desk) : USUAL, h = new Date(at).getHours();
  return from === to ? false : from > to ? h >= from || h < to : h >= from && h < to;
}

export const APP = "com.leeguooooo.shikigami.app";
/** How long the app has to say that it showed something: when it runs, and when it has to start first. */
const SHOW_MS = 10_000, START_MS = 30_000, LAUNCH_MS = 10 * 60_000, AGAIN_MS = 60_000, TRIES = 3, MISSED_MS = 5 * 60_000;
const DAY = 86_400_000, STALE_MS = DAY / 2, KEEP_MS = 7 * DAY;

const key = (id: string) => "notice:" + id;
export const noticeOf = (desk: Desk, id: string): Notice | undefined => desk.get<Notice | null>(key(id)) ?? undefined;
export const notices = (desk: Desk): Notice[] => (desk.db.query("select v from local where k glob 'notice:*' and v!='null' order by rowid").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Notice).sort((a, b) => a.at - b.at);
export const forgetNotice = (desk: Desk, id: string): void => { desk.db.run("delete from local where k=?", [key(id)]); };
/** Changes one that is there. */
export const amend = (desk: Desk, id: string, more: Partial<Notice>): void => { desk.db.transaction(() => { const n = noticeOf(desk, id); if (n) desk.set(key(id), { ...n, ...more }); }).immediate(); };
export const raise = (desk: Desk, n: Omit<Notice, "to"> & { to?: Notice["to"] }): void => desk.set(key(n.id), { to: "mac", ...n, title: withoutIds(desk, n.title), text: withoutIds(desk, n.text), ...(n.body === undefined ? {} : { body: withoutIds(desk, n.body) }) } satisfies Notice);

/** The app's child, while an app that can show notifications runs. */
export const attach = (desk: Desk): void => { if (desk.get<number | null>("notify-app") !== process.pid) desk.set("notify-app", process.pid); };
export function alive(desk: Desk): boolean {
  const pid = desk.get<number | null>("notify-app");
  if (typeof pid !== "number") return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
/** Starts the app behind everything else, unless it runs: opening it again would bring its window up. */
export async function startApp(desk: Desk, at = Date.now()): Promise<void> {
  if (alive(desk) || at - (desk.get<number>("notify-start") ?? 0) < LAUNCH_MS) return;
  desk.set("notify-start", at);
  const running = await desk.exec("/usr/bin/lsappinfo", "find", "bundleid=" + APP);
  if (running === null || /ASN:/.test(running)) return;
  await desk.exec("open", "-g", "-j", "-b", APP, "--args", "-renewed", "closed");
}
/** What became of it on the Mac. */
export function reached(desk: Desk, id: string, at: number): "shown" | "waiting" | "failed" {
  const n = noticeOf(desk, id);
  if (!n || n.failed) return "failed";
  if (n.shown) return "shown";
  const began = desk.get<number>("notify-start") ?? 0;
  return at - n.at < (at - began < START_MS ? START_MS : SHOW_MS) ? "waiting" : "failed";
}

/** A message in the user's chat with themselves: an answer to what they wrote there, or what they were not at the Mac for. */
export async function toSelf(desk: Desk, text: string, id: string = randomUUID()): Promise<string | undefined> {
  const me = desk.plan()?.owner;
  if (!me || desk.api.identity() !== me) throw Error("Lark login changed");
  const sent = await desk.api.get("im", "+messages-send", "--user-id", me, "--text", withoutIds(desk, text), "--idempotency-key", id);
  return typeof sent?.message_id === "string" ? sent.message_id : undefined;
}

export type Say = { tier: "fault" | "fyi"; title: string; body?: string; id?: string; open?: Where; who?: string; group?: string; /** At the Mac, if the caller knows better. */ here?: boolean };
/** What was told is no longer so. */
export const clear = (desk: Desk, id: string): void => { const n = noticeOf(desk, id); if (n && n.over === undefined) amend(desk, id, { over: true }); };
/** Tells the user something. The same thing, by its ID, is told once until it is over. */
export async function tell(desk: Desk, text: string, about: Say, at = Date.now()): Promise<void> {
  const { here, ...more } = about, id = about.id ?? randomUUID(), how = choice(desk), old = noticeOf(desk, id);
  if (how[about.tier] === "off" || (old && !old.over)) return;
  const n = { ...more, id, text, at, open: about.open ?? { page: "home" as const } };
  if (about.tier === "fyi") return raise(desk, n); // shown whenever the app runs; nothing is started for it
  const present = here ?? (await desk.present().catch(() => false));
  raise(desk, { ...n, to: present || !how.lark ? "mac" : "lark" });
  if (present || !desk.plan()) await startApp(desk, at).catch(() => {}); // without Lark it waits on the Mac
  else await carry(desk, at);
}

/** Lark did not take it, as with an expired sign-in: another app may (own-chat.ts). */
export const pastLark = (n: Notice): boolean => n.larked === undefined && (n.tries ?? 0) >= TRIES;
/** One look of the service: what the Mac did not show goes to Lark, and the other way round. */
export async function carry(desk: Desk, at = Date.now()): Promise<void> {
  const how = choice(desk);
  for (const n of notices(desk)) {
    if (at - n.at > KEEP_MS || (n.tier === "fyi" && !n.sent && at - n.at > STALE_MS)) { forgetNotice(desk, n.id); continue; }
    if (n.tier !== "fault" || n.over || n.seen || n.larked || !how.lark) continue;
    // Do Not Disturb hides it, and macOS says that it was shown: what nobody clicked goes to Lark, like a request.
    if (n.shown && at - n.shown < MISSED_MS) continue;
    const tries = n.tries ?? 0;
    if (tries >= TRIES || (n.to === "mac" && !n.shown && reached(desk, n.id, at) !== "failed") || asleep(at, desk) || at - (n.tried ?? 0) < AGAIN_MS) continue;
    amend(desk, n.id, { to: "lark", tries: tries + 1, tried: at });
    const sent = await toSelf(desk, n.text).catch(() => undefined);
    if (sent !== undefined) amend(desk, n.id, { larked: at });
    // Out of reach, as with an expired sign-in: then the Mac has it after all.
    else if (tries + 1 >= TRIES) amend(desk, n.id, { to: "mac", at, failed: undefined, sent: undefined });
  }
}

/** For a notification: one line, without marks, addresses of sessions and links. */
export function plain(text: string, max = 90): string {
  const s = text.replace(/https?:\/\/\S+/g, "").replace(/\b(?:claude|codex)-[0-9a-f]{8}\b/g, "").replace(/`{1,3}|\*\*|__|^#+\s*|^\s*[-*>]\s+/gm, "").replace(/\p{Extended_Pictographic}\p{M}*/gu, "").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
}
/** The first sentence of a request, for one that came without a short form. */
export function gist(text: string, max = 90): string {
  const lines = text.split("\n").map((x) => plain(x, 1_000)).filter(Boolean), one = /^.*?(?:[。！？!?；;](?=.)|\.(?=\s))/u.exec(lines[0] ?? "")?.[0] ?? lines[0] ?? "";
  return plain(one.replace(/[。；;.]$/, ""), max);
}
