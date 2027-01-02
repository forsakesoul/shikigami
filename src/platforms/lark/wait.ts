// What a session waits for: whom, for what, and what it does after the answer. One command, on the list that lies outside of
// every session (board.ts). What waits for the user is a request as well (oncall-ask.ts), with choices to press.
//
// Three things keep a matter from being lost while the user is away: a session gets its own list back after its context was
// compacted, a new session can take over from one that is gone, and with a free hand what can be undone goes on by itself.
import { countWait, recordWaitActivity, weekly } from "../../wait-stats.ts";
import { claudeMemory } from "../../claude-context.ts";
import { LETTERS, option, read, type Choice } from "../../choices.ts";
import { dm } from "../../deliver.ts";
import { detectLang, localeOf, promptLocale, type Locale } from "../../i18n.ts";
import { selfTyped } from "../../idle.ts";
import type { Context } from "../../told.ts";
import { projectOf } from "../../sessions/history.ts";
import { reaches } from "../../sessions/put-state.ts";
import { handBack, backText, sameWords } from "./ask-less.ts";
import { finish, items, put, sameWho, type Back, type Item } from "./board.ts";
import type { Desk } from "./oncall.ts";
import { all, ask, openAsks, save, type Ask } from "./oncall-ask.ts";
import { isGrave } from "./oncall-delegate.ts";
import { active, FREE, isFree, note } from "./oncall-mandate.ts";
import { CODE_LONG, CODE_MAX, codeChoice, dropCode, writeCode } from "./wait-code.ts";

/** next: what the session does after the answer. undo: how to take back what it advises. took: it went ahead with that, as nobody answered. */
export interface Wait { item: string; next: string; undo?: string; took?: { best: number; at: number }; tries?: number; tried?: number;
  /** It needs the user there, for a code that is made only then (wait-code.ts). wanted: when they said they are. heard: the session knows. made: it was shown. */
  code?: true; wanted?: number; heard?: true; made?: number }

/** So long the user has before a session goes ahead with what it advises. Only with a free hand, and only what can be undone. */
export const AHEAD_MS = 30 * 60_000;
const AGAIN_MS = 10 * 60_000, LOOK_MS = 60_000, MOST_WHAT = 200, MOST_NEXT = 200, MOST_OPTION = 60, MOST_UNDO = 300, RECENT_MS = 7 * 86_400_000, TOLD = "waits-told";

/** May it go on without an answer? What reads like a risk never does, whatever the session says about undoing it. */
export const goesAhead = (a: Pick<Ask, "text" | "wait" | "choice">): boolean =>
  !!a.wait?.undo && a.choice !== undefined && a.choice.best >= 0 && ![a.text, a.wait.next, ...a.choice.options].some(isGrave);

/** The words of an answer as a choice, wherever it was written: "B", "2B" in a list, or a sentence. */
export function picked(a: Ask, state: Ask["state"], said: string | undefined): { state: Ask["state"]; words?: string; picked?: number } {
  const c = a.choice;
  if (!c || state === "expired" || state === "no") return { state, ...(said === undefined ? {} : { words: said }) };
  if (state === "yes") return c.best < 0 ? { state } : { state, picked: c.best };
  const r = read(said ?? "", c, 1, 1);
  if (r === undefined || r === "unclear" || r.kind === "words") return { state: "words", words: said };
  if (r.kind === "pick") return { state: "words", words: r.text, picked: r.at };
  return r.kind === "no" ? { state: "no" } : picked(a, "yes", undefined);
}

const left = (desk: Desk, owner: string, but?: string): Item[] => items(desk).filter((x) => x.id !== but && sameWho(x.owner, owner));
const line = (x: Item, zh: boolean): string => "- " + x.id + " " + x.what + (x.back ? (x.back.ready ? (zh ? "，做好了，还没告诉 " + x.back.to : ": done, " + x.back.to + " has not been told") : (zh ? "，" + x.back.to + " 在等，做好了要告诉对方" : ": " + x.back.to + " waits for it and is to be told")) : x.waits === undefined ? (zh ? "（没在等人）" : " (waits for nobody)") : (zh ? "，在等" : ", waits for ") + (x.waits === "me" ? (zh ? "用户" : "the user") : x.waits)) + (x.next ? (zh ? "。答了以后：" : ". Then: ") + x.next : "");
const quoted = (text: string) => text.split("\n").map((l) => "> " + l).join("\n");

/** What the session is told of the answer: what to do now, and what else of its own is open. */
export function waitNote(desk: Desk | undefined, a: Ask, l: Locale): string {
  const w = a.wait!, c = a.choice, zh = promptLocale(l) === "zh", me = selfTyped(), took = w.took, one = a.picked === undefined ? undefined : option(c!, a.picked);
  const more = desk ? left(desk, a.owner, w.item) : [], other = took !== undefined && a.picked !== took.best;
  const undo = took && other && w.undo ? (zh ? "你已经按 " + option(c!, took.best) + " 先做了：先照你写的撤回，「" + w.undo + "」。" : " You went ahead with " + option(c!, took.best) + ": take that back first, as you wrote: " + w.undo + ".") : "";
  return zh
    ? "式神：你在等用户定的事（" + w.item + "），" + (a.state === "expired" ? "一直没有答复，不再问了。没答复不等于同意。" : a.state === "no" ? "用户说先别做。" + undo : (one ? "用户" + (a.state === "yes" ? "同意按你建议的来：" : "选了 ") + one + "。" + (a.words && a.words !== one ? "补充的话也照办：\n" + quoted(a.words) + "\n" : "") : a.state === "yes" ? "用户同意，没有另外选。" : "用户回了话，按这句话做：\n" + quoted(a.words ?? "") + "\n") + undo + "你记的下一步：" + w.next + "。")
      + "办完就划掉：" + me + " oncall wait done " + w.item + "。只对这一件有效，不是对删数据、花钱、给权限这类事的同意，也不解除宿主的权限检查。\n" + quoted(a.text) + (more.length > 0 ? "\n你还记着这几件：\n" + more.map((x) => line(x, true)).join("\n") : "")
    : "Shikigami: about what you wait for from the user (" + w.item + "): " + (a.state === "expired" ? "there was no answer, and they are not asked any more. No answer is not a yes." : a.state === "no" ? "they said not for now." + undo : (one ? "they " + (a.state === "yes" ? "agreed to what you advised: " : "chose ") + one + "." + (a.words && a.words !== one ? " Do what they added as well:\n" + quoted(a.words) + "\n" : "") : a.state === "yes" ? "they agreed, and chose nothing else." : "they wrote this. Do as it says:\n" + quoted(a.words ?? "") + "\n") + undo + " Your next step: " + w.next + ".")
      + " Tick it off when it is done: " + me + " oncall wait done " + w.item + ". It holds for this one matter. It is no yes to deleting data, spending or giving access, and lifts no permission check of your host.\n" + quoted(a.text) + (more.length > 0 ? "\nYou also noted:\n" + more.map((x) => line(x, false)).join("\n") : "");
}
function aheadNote(a: Ask, l: Locale): string {
  const one = option(a.choice!, a.choice!.best), w = a.wait!, me = selfTyped();
  return promptLocale(l) === "zh"
    ? "式神：你等用户定的事（" + w.item + "），30 分钟没有人答。用户开着「放手做」，这件你写了能撤回，就按你建议的先做：" + one + "。你记的下一步：" + w.next + "。怎么撤回已经替你记下了：" + w.undo + "。动手前再看一眼，如果其实撤不回，就不要做，用 " + me + " oncall ask --final 请示。这不是用户的答复；用户改了主意会再叫醒你，到时先撤回再改。不解除宿主的权限检查。\n" + quoted(a.text)
    : "Shikigami: nobody answered within 30 minutes what you wait for (" + w.item + "). The user has Free hand on, and you wrote that this can be undone, so go ahead with what you advised: " + one + ". Your next step: " + w.next + ". How to undo it is noted for you: " + w.undo + ". Look once more before you begin: if it cannot be undone after all, do not do it and use " + me + " oncall ask --final. This is not the user's answer. If they choose something else, a message wakes you: undo it then, and change. It lifts no permission check of your host.\n" + quoted(a.text);
}

/** With a free hand nothing that can be undone stands still: after a while the session goes on with what it advised. */
export async function ahead(desk: Desk, at = Date.now()): Promise<void> {
  const waits = openAsks(desk).filter((a) => a.wait && !a.wait.took && !a.later);
  if (waits.length === 0) return;
  const free = active(desk, at).find((m) => m.id === FREE);
  /** Changed only as long as nobody answered it. */
  const change = (id: string, to: (a: Ask) => Ask): boolean => desk.db.transaction(() => {
    const now = desk.get<Ask | null>("ask:" + id);
    if (now?.state !== "open" || !now.wait) return false;
    save(desk, to(now));
    return true;
  }).immediate();
  for (const a of waits) {
    if (!free || !goesAhead(a)) {
      // It was only on the list, since it would go on by itself. Now it will not, so the user is asked like for any other.
      if (a.calm) change(a.id, ({ calm: _, ...now }) => ({ ...now, pooled: true }));
      continue;
    }
    if (!a.calm) change(a.id, (now) => ({ ...now, calm: true, pooled: false, lark: undefined }));
    if (at - Math.max(a.at, a.again ?? 0, free.at) < AHEAD_MS || at - (a.wait!.tried ?? 0) < AGAIN_MS) continue;
    const best = a.choice!.best;
    // Before the message: an answer that comes meanwhile then knows what is under way.
    if (!change(a.id, (now) => ({ ...now, wait: { ...now.wait!, took: { best, at } } }))) continue;
    const out = await dm(desk.exec, a.owner, aheadNote(a, localeOf(desk.get("locale")))).catch(() => null);
    if (reaches(out, a.owner)) note(desk, a.owner, a.text.slice(0, 300) + " → " + option(a.choice!, best), a.wait!.undo!, FREE, at);
    else change(a.id, (now) => { const { took: _, ...w } = now.wait!; return { ...now, wait: { ...w, tries: (w.tries ?? 0) + 1, tried: at } }; });
  }
}

const GH_MS = 15 * 60_000, TELL_TRIES = 3;
const checked = new WeakMap<Desk, number>();
/** What somebody waits for from us: is it out? Then its session tells them, under their message. */
export async function tellBack(desk: Desk, at = Date.now()): Promise<void> {
  const open = items(desk).filter((x) => x.back);
  const set = (id: string, to: (b: Back) => Back) => desk.db.transaction(() => { const x = items(desk).find((i) => i.id === id); if (x?.back) put(desk, id, { back: to(x.back) }, x.at); }).immediate();
  const pends = (x: Item) => x.back!.when !== undefined && !x.back!.ready && !x.back!.off;
  if (open.some(pends) && at - (checked.get(desk) ?? 0) >= GH_MS) {
    checked.set(desk, at);
    for (const x of open.filter(pends)) { const how = await outcome(desk, x.back!.when!); if (how) set(x.id, (b) => ({ ...b, [how]: at })); }
  }
  for (const x of items(desk)) {
    const b = x.back;
    if (!(b?.ready ?? b?.off) || !b || (b.tries ?? 0) >= TELL_TRIES || at - (b.woken ?? 0) < (b.tries ? AGAIN_MS : 0) || !x.owner || reached(b)) continue;
    const zh = promptLocale(localeOf(desk.get("locale"))) === "zh", me = selfTyped(), done = me + " oncall wait done " + x.id;
    const where = [x.chat && (zh ? "聊天 " : "chat ") + x.chat, b.under && (zh ? "对方的原消息 " : "their message ") + b.under].filter(Boolean).join(zh ? "，" : ", ");
    const out = await dm(desk.exec, x.owner, b.off ? (zh
      ? "式神：" + b.to + " 之前在等的「" + x.what + "」（" + x.id + "），" + b.when + " 关掉了，写的是不做。要不要告诉对方由用户定：" + me + " oncall wait '…' --for me --option … --then …。告诉了就 " + done + " --sent <消息 ID>，不说就 " + done + " --no-need。"
      : "Shikigami: " + b.when + ", which " + b.to + " is waiting for (" + x.id + "): " + x.what + ", was closed as not planned. Whether to tell them is for the user: " + me + " oncall wait '…' --for me --option … --then …. Once they are told: " + done + " --sent <message ID>; if not: " + done + " --no-need.") : zh
      ? "式神：" + b.to + " 之前在等的事做好了（" + x.id + "）：" + x.what + (b.when ? "（" + b.when + " 已关闭并发布）" : "") + "。去告诉对方一声" + (where ? "，" + where : "") + "。有原消息就在那条下面回。先看一眼对方要的是不是这个，是不是已经有人说过。发出去以后划掉：" + done + " --sent <你发的消息 ID>。不用说了就 " + done + " --no-need。平时发消息要用户同意的，这条也一样。"
      : "Shikigami: what " + b.to + " was waiting for is done (" + x.id + "): " + x.what + (b.when ? " (" + b.when + " is closed and released)" : "") + ". Tell them" + (where ? ", " + where : "") + ". Reply under their message if there is one. First look whether this is what they asked for, and whether somebody told them already. Once it is sent, tick it off: " + done + " --sent <the ID of your message>. If they need not be told: " + done + " --no-need. Where your messages need the user's yes, this one does too.").catch(() => null);
    const ok = reaches(out, x.owner);
    set(x.id, (now) => ({ ...now, woken: at, tries: ok ? TELL_TRIES : (now.tries ?? 0) + 1 }));
  }
}
const reached = (b: Back): boolean => (b.tries ?? 0) >= TELL_TRIES;
/** Closed as done, and in a release that came after that. A repository without releases has it as soon as it is closed. */
async function outcome(desk: Desk, when: string): Promise<"ready" | "off" | undefined> {
  const m = ISSUE.exec(when);
  if (!m) return undefined;
  const get = async (path: string): Promise<Record<string, unknown> | null> => { try { return JSON.parse((await desk.exec("gh", "api", "repos/" + m[1] + "/" + path)) ?? "") as Record<string, unknown>; } catch { return null; } };
  const issue = await get("issues/" + m[2]), closed = Date.parse(String(issue?.closed_at));
  if (issue?.state !== "closed" || Number.isNaN(closed)) return undefined;
  if (issue.state_reason === "not_planned" || issue.state_reason === "duplicate") return "off";
  const all = await get("releases?per_page=10") as unknown;
  if (!Array.isArray(all)) return undefined; // it could not be read: later
  return all.length === 0 || (all as { draft?: boolean; published_at?: unknown }[]).some((r) => !r.draft && Date.parse(String(r.published_at)) > closed) ? "ready" : undefined;
}
const ISSUE = /^([\w.-]+\/[\w.-]+)#(\d{1,7})$/;

type Told = Record<string, number>;
export const heardList = (desk: Desk, owner: string, at: number): void => { const t = desk.get<Told | null>(TOLD) ?? {}; desk.set(TOLD, Object.fromEntries([...Object.entries(t).filter(([k]) => k !== owner), [owner, at]].slice(-100))); };
const waiting = (x: Item): boolean => x.back ? x.back.ready === undefined && x.back.off === undefined : x.waits !== undefined;
const COUNTS = "wait-wake-counts";
type Counts = { candidates: number; allWaiting: number };
const counts = (desk: Desk): Counts => desk.get<Counts | null>(COUNTS) ?? { candidates: 0, allWaiting: 0 };
const looked = new WeakMap<Desk, { at: number; tried: Map<string, number> }>();
/** A session whose context was compacted since it saw its list gets it again, once. */
export async function bringBack(desk: Desk, at = Date.now(), memory: (owner: string) => Context | null = claudeMemory): Promise<void> {
  const was = looked.get(desk) ?? { at: 0, tried: new Map<string, number>() };
  if (at - was.at < LOOK_MS) return;
  countWait(desk, at);
  looked.set(desk, { ...was, at });
  const told = desk.get<Told | null>(TOLD) ?? {}, by = new Map<string, Item[]>();
  const board = items(desk);
  recordWaitActivity(desk, at, { readyUntold: board.filter(x => x.back?.ready !== undefined && x.back.off === undefined).length });
  for (const x of board) if (x.owner.startsWith("claude-")) by.set(x.owner, [...(by.get(x.owner) ?? []), x]);
  for (const [owner, list] of by) {
    if (at - (was.tried.get(owner) ?? 0) < AGAIN_MS) continue;
    let c: Context | null = null;
    try { c = memory(owner); } catch { /* no transcript to read */ }
    if (!c || c.compacted <= (told[owner] ?? Math.min(...list.map((x) => x.at)))) continue;
    const quiet = list.every(waiting);
    // Count a skipped compaction once across polls and restarts. It has not
    // been delivered: if work becomes actionable the list is still eligible.
    if (quiet) {
      const skipped = desk.get<Told | null>("waits-skipped") ?? {};
      if ((skipped[owner] ?? 0) >= c.compacted) continue;
      desk.set("waits-skipped", Object.fromEntries([...Object.entries(skipped).filter(([k]) => k !== owner), [owner, c.compacted]].slice(-100)));
    }
    countWait(desk, at, row => { row.candidates++; if (quiet) row.allWaiting++; });
    const n = counts(desk);
    desk.set(COUNTS, { candidates: n.candidates + 1, allWaiting: n.allWaiting + Number(quiet) });
    if (quiet) continue;
    was.tried.set(owner, at);
    const zh = promptLocale(localeOf(desk.get("locale"))) === "zh", me = selfTyped();
    const out = await dm(desk.exec, owner, (zh ? "式神：你的上下文刚压缩过。你之前记下、还没完的事：\n" : "Shikigami: your context was compacted. What you noted before and have not finished:\n") + list.map((x) => line(x, zh)).join("\n") + (zh ? "\n接着手上的做，在等的不要再问一遍。办完就划掉：" + me + " oncall wait done <编号>" : "\nGo on with what you were doing, and do not ask again for what waits. Tick off what is done: " + me + " oncall wait done <id>")).catch(() => null);
    if (reaches(out, owner)) heardList(desk, owner, at);
  }
}

const USAGE = `shikigami oncall wait --stats                  anonymous wake counts
shikigami oncall wait --stats --weekly         compare two complete 7-day periods (UTC)
shikigami oncall wait                          what this session waits for
shikigami oncall wait "<what>" --for me|<name> --then "<what you do after the answer>" [--chat <id>]
  for the user, with 2 to 4 choices: --option "<…>" --option "<…>" [--recommend <A-D>] [--undo "<how to take back what you recommend>"]
somebody waits for us, and is to be told once it is done:
shikigami oncall wait "<what>" --from <name> [--chat <id>] [--under <id of their message>] [--when <#issue or owner/repo#issue>]
shikigami oncall wait ready <id>               it is done now (with --when this is seen by itself)
shikigami oncall wait done <id>                [--sent <id of the message that told them> | --no-need]
shikigami oncall wait take <id>                one that a closed session of this project left
the user has to be there, for a code that is good for a few minutes:
shikigami oncall wait "<what>" --for me --code --then "<…>"
shikigami oncall wait code <id> --minutes <1-60> [--qr] -     once you are woken: the code, on standard input`;

/** The sessions that run now, by every address they answer to. null: it cannot be told. */
export type Live = () => Promise<ReadonlySet<string> | null>;
const live: Live = async () => { const m = await (await import("../../wake-cli.ts")).liveAddresses(process.env); return m && new Set([...m.keys(), ...[...m.values()].map((x) => x.toLowerCase())]); };
const runs = (all: ReadonlySet<string>, owner: string): boolean => [...all].some((x) => sameWho(x, owner));

/** `shikigami oncall wait` */
export async function wait(desk: Desk, args: string[], session: () => string, o: { live?: Live; dir?: string; at?: number; read?: () => Promise<string> } = {}): Promise<void> {
  if (args.length === 2 && args[0] === "--stats" && args[1] === "--weekly") {
    console.log(JSON.stringify(weekly(desk, o.at ?? Date.now())));
    return;
  }
  if (args.length === 1 && args[0] === "--stats") {
    const { candidates, merged } = desk.wake().wakeCounts ?? { candidates: 0, merged: 0 };
    const n = counts(desk);
    console.log(JSON.stringify({ chat: { candidates, merged }, restore: { candidates: n.candidates, allWaiting: n.allWaiting } }));
    return;
  }
  const owner = session(), at = o.at ?? Date.now(), dir = o.dir ?? projectOf(process.cwd()).dir, zh = promptLocale(detectLang()) === "zh", opts: Record<string, string> = {}, options: string[] = [], rest: string[] = [];
  let again = false, noNeed = false, code = false, qr = false;
  for (let i = 0; i < args.length; i++) {
    const m = /^--(for|then|chat|option|recommend|undo|from|under|when|sent|minutes)$/.exec(args[i]!);
    if (args[i] === "--again") again = true;
    else if (args[i] === "--no-need") noNeed = true;
    else if (args[i] === "--code") code = true;
    else if (args[i] === "--qr") qr = true;
    else if (m) { const v = args[++i]?.replace(/\s+/g, " ").trim(); if (!v) throw Error(USAGE); if (m[1] === "option") options.push(v); else opts[m[1]!] = v; }
    else if (args[i]!.startsWith("--")) throw Error(USAGE);
    else rest.push(args[i]!);
  }
  /** Its whole list: what stands here need not be sent again after this. */
  const list = () => { const mine = left(desk, owner); heardList(desk, owner, at); return mine.length === 0 ? (zh ? "你没有记着在等的事。" : "You have noted nothing that is open.") : (zh ? "你记着的：\n" : "What you noted:\n") + mine.map((x) => line(x, zh)).join("\n")
    // A timer of its own can only be ended by the session itself.
    + (mine.every(waiting) ? (zh ? "\n这些都在等人。没有别的可做就结束这一轮，把自己设的定时提醒也关掉，有答复或到了该再问的时候会叫醒你。" : "\nAll of these wait for somebody. If you have nothing else to do, end your turn and switch off any timer or loop of your own: you are woken when there is an answer, or when it is time to ask again.") : ""); };
  const plain = Object.keys(opts).length === 0 && options.length === 0;
  if (rest.length === 0) {
    if (!plain) throw Error(USAGE);
    console.log(list());
    // Left by a session of this project that is gone. Never moved by itself: two sessions would do the same.
    const others = items(desk).filter((x) => x.dir === dir && !sameWho(x.owner, owner)), all = others.length > 0 ? await (o.live ?? live)() : null, over = all ? others.filter((x) => !runs(all, x.owner)) : [];
    if (over.length > 0) console.log((zh ? "\n这个项目里已经关掉的会话留下的，要接着做就运行 oncall wait take <编号>：\n" : "\nLeft by closed sessions of this project. To go on with one: oncall wait take <id>\n") + over.map((x) => line(x, zh)).join("\n"));
    return;
  }
  if (rest[0] === "code" && rest.length === 3) {
    const x = items(desk).find((i) => i.id === rest[1]), a = x?.ask ? desk.get<Ask | null>("ask:" + x.ask) : null, min = Number(opts.minutes);
    if (rest[2] !== "-" || Object.keys(opts).join() !== "minutes" || options.length > 0 || again || code || noNeed || !Number.isInteger(min) || min < 1 || min > CODE_MAX) throw Error(USAGE);
    if (!x || !sameWho(x.owner, owner) || a?.state !== "open" || !a.wait?.code) throw Error("No such item of this session that waits for a code: " + rest[1]);
    if (a.wait.wanted === undefined) throw Error("Not shown: the user has not said that they are there. You are woken when they do; make it then");
    const text = (await (o.read ?? (() => Bun.stdin.text()))()).trim();
    if (!text || text.length > CODE_LONG) throw Error("Nothing usable on standard input");
    writeCode(a.id, { text, qr, till: at + min * 60_000 });
    save(desk, { ...a, wait: { ...a.wait, made: at } });
    console.log(zh ? "显示给用户了，" + min + " 分钟后收起。办成了：oncall wait done " + x.id + "。过期了用户会再点，到时再叫醒你。" : "The user sees it, for " + min + " minutes. When it worked: oncall wait done " + x.id + ". If its time is over they press again, and you are woken.");
    return;
  }
  if (qr || opts.minutes) throw Error(USAGE);
  if (noNeed && rest[0] !== "done") throw Error(USAGE);
  if ((rest[0] === "done" || rest[0] === "take" || rest[0] === "ready") && rest.length === 2 && (plain || (rest[0] === "done" && Object.keys(opts).join() === "sent"))) {
    const id = rest[1]!, x = items(desk).find((i) => i.id === id);
    if (!x) throw Error("No such item: " + id);
    if (rest[0] !== "take" && !sameWho(x.owner, owner)) throw Error("That one is of another session (" + x.owner + "). If that is closed: oncall wait take " + id);
    if (rest[0] === "ready") {
      if (!x.back) throw Error("Nobody waits for that one. Tick it off: oncall wait done " + id);
      put(desk, id, { back: { ...x.back, ready: x.back.ready ?? at, tries: TELL_TRIES } }, at); // whoever says so knows it
      console.log(zh ? "记下了。现在去告诉 " + x.back.to + (x.back.under ? "，在 " + x.back.under + " 下面回" : "") + "，发出去以后：oncall wait done " + id + " --sent <消息 ID>" : "Noted. Now tell " + x.back.to + (x.back.under ? ", under " + x.back.under : "") + ", and then: oncall wait done " + id + " --sent <message ID>");
      return;
    }
    if (rest[0] === "done") {
      if (!x.back && (noNeed || opts.sent)) throw Error(USAGE);
      if (x.back && !noNeed) {
        if (!opts.sent) throw Error("Not ticked off: " + x.back.to + " is to be told. Once your message is out: oncall wait done " + id + " --sent <its ID>. If they need not be told: --no-need");
        const s = [desk, ...desk.others].map((d) => { try { return d.wake().senders?.[opts.sent!]; } catch { return undefined; } }).find((y) => y && !y.got);
        if (!s || (x.chat && s.chat !== x.chat)) throw Error("Not ticked off: no message with that ID was sent " + (x.chat ? "in " + x.chat : "by a session") + ". Look whether it went out");
      }
      finish(desk, id, at);
      if (x.ask) dropCode(x.ask);
      console.log((zh ? "已划掉。" : "Ticked off. ") + list());
      return;
    }
    if (!sameWho(x.owner, owner)) {
      const all = await (o.live ?? live)();
      if (!all) throw Error("Not taken: which sessions run now cannot be told. Try again");
      if (runs(all, x.owner)) throw Error("Not taken: " + x.owner + " still runs and has it");
      desk.db.transaction(() => {
        put(desk, id, { owner }, at);
        const a = x.ask ? desk.get<Ask | null>("ask:" + x.ask) : null;
        if (a) save(desk, { ...a, owner }); // the answer comes here from now on
      }).immediate();
    }
    console.log((zh ? "接过来了，以后的答复会送到这里。\n" : "It is yours now, and the answer comes here.\n") + list());
    return;
  }
  const what = rest[0]!.replace(/\s+/g, " ").trim(), whom = opts.for, next = opts.then;
  if (opts.sent) throw Error(USAGE);
  if (opts.from) {
    if (rest.length !== 1 || !what || what.length > MOST_WHAT || opts.from.length > 60 || whom || next || opts.recommend || opts.undo || options.length > 0 || (opts.under && !/^[\w@.:=+/-]{1,200}$/.test(opts.under))) throw Error(USAGE);
    let when = opts.when;
    if (when?.startsWith("#")) when = ((await desk.exec("gh", "repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner").catch(() => null)) ?? "").trim() + when;
    if (when !== undefined && !ISSUE.test(when)) throw Error("Which issue is that? Write it as --when owner/repo#12");
    const had = left(desk, owner).find((x) => x.back?.to === opts.from && sameWords(x.what, what));
    if (had && !again) { console.log((zh ? "已经记过了（" + had.id + "）。\n" : "Noted already (" + had.id + ").\n") + list()); return; }
    const x = put(desk, undefined, { what, owner, chat: opts.chat ?? null, dir, back: { to: opts.from, ...(opts.under ? { under: opts.under } : {}), ...(when ? { when } : {}) } }, at);
    console.log((zh ? "记下了（" + x.id + "）。" + (when ? when + " 关闭并发布以后会叫醒你去告诉对方。" : "做好了运行 oncall wait ready " + x.id + "。") : "Noted (" + x.id + "). " + (when ? "Once " + when + " is closed and released you are woken to tell them. " : "When it is done: oncall wait ready " + x.id + ". ")) + "\n" + list());
    return;
  }
  if (opts.under || opts.when) throw Error(USAGE);
  if (rest.length !== 1 || !what || !whom || !next || what.length > MOST_WHAT || next.length > MOST_NEXT || (opts.undo?.length ?? 0) > MOST_UNDO) throw Error(USAGE);
  const best = opts.recommend === undefined ? -1 : LETTERS.indexOf(opts.recommend.toUpperCase());
  if (options.length === 1 || options.length > LETTERS.length || options.some((x) => x.length > MOST_OPTION) || (opts.recommend !== undefined && (opts.recommend.length !== 1 || best < 0 || best >= options.length)) || (opts.undo !== undefined && best < 0) || (whom !== "me" && options.length > 0)) throw Error(USAGE);
  if (code && (whom !== "me" || options.length > 0)) throw Error(USAGE);
  if (code) options.push(...codeChoice[localeOf(desk.get("locale"))]);
  const alike = left(desk, owner).find((x) => (x.waits === "me") === (whom === "me") && x.waits !== undefined && sameWords(x.what, what));
  if (alike && !again) {
    if (whom === "me") countWait(desk, at, row => row.alreadyWaiting++);
    const h = Math.round((at - alike.since) / 3_600_000);
    console.log((zh ? "没有再记：这件已经在等了（" + alike.id + "，" + (h > 0 ? h + " 小时" : "不到一小时") + "）：" + alike.what + "。用户看得到，不要再问。确实是另一件，就加 --again。\n" : "Not noted again: this waits already (" + alike.id + ", " + (h > 0 ? h + " h" : "less than an hour") + "): " + alike.what + ". It is in front of them, so do not ask again. If it is another matter, add --again.\n") + list());
    return;
  }
  if (whom !== "me") {
    const x = put(desk, undefined, { what, owner, waits: whom, next, chat: opts.chat ?? null, dir }, at);
    console.log((zh ? "记下了（" + x.id + "）。" : "Noted (" + x.id + "). ") + list());
    return;
  }
  const had = again ? undefined : all(desk).filter((a) => a.wait && sameWho(a.owner, owner) && a.state !== "open" && a.state !== "expired" && at - (a.decided ?? 0) < RECENT_MS && sameWords(a.text, what)).at(-1);
  if (had) {
    countWait(desk, at, row => row.alreadyAnswered++);
    console.log((zh ? "没有再问：用户已经答过。真的要再问，就加 --again。\n" : "Not asked again: the user has answered this. If you must ask again, add --again.\n") + waitNote(undefined, had, detectLang()));
    return;
  }
  const choice: Choice | undefined = options.length > 0 ? { background: "", options, best, otherwise: "" } : undefined;
  const sure = goesAhead({ text: what, choice, wait: { item: "", next, ...(opts.undo ? { undo: opts.undo } : {}) } }) && isFree(desk, at);
  // What can be looked up is not for the user. What goes on by itself anyway may stand here.
  const back = sure || code ? undefined : handBack(desk, owner, what, at);
  if (back) throw Error(backText(back, []));
  const item = put(desk, undefined, { what, owner, waits: "me", next, chat: opts.chat ?? null, dir }, at);
  let a: Ask;
  try { a = await ask(desk, owner, what, at, undefined, { wait: { item: item.id, next, ...(opts.undo ? { undo: opts.undo } : {}), ...(code ? { code: true as const } : {}) }, ...(choice ? { choice } : {}), ...(sure ? { calm: true } : {}) }); }
  catch (e) { finish(desk, item.id, at); throw e; }
  put(desk, item.id, { ask: a.id }, at);
  if (!code) recordWaitActivity(desk, at, { again });
  console.log((zh ? "记下了（" + item.id + "），用户在总览和手机上能点着答，答了会叫醒你。" + (code ? "先不要生成：用户点了「我在」会叫醒你，那时再做。" : sure ? "用户开着「放手做」，30 分钟没人答就按你建议的先做，到时会叫醒你。" : "没答之前不要做。") + "先做别的；没有别的可做就结束这一轮，不要定时来看。\n" : "Noted (" + item.id + "). The user can answer with one press, on the Mac or the phone, and that wakes you. " + (code ? "Do not make it yet: you are woken once they say that they are there. " : sure ? "They have Free hand on: without an answer in 30 minutes you are woken to go ahead with what you advise. " : "Do nothing of it before that. ") + "Go on with other work. If there is none, end your turn, and set no timer to look.\n") + list());
}
