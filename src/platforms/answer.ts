// An answer that the user asks for in the app, reads and sends themselves, in any chat that waits. The app writes down what they
// want, and the service does it: only that one reads chats, starts an AI and sends. The ten seconds to take a message back run in
// the app's own process. If that ends first, or the Mac sleeps, nothing was sent and the text is a draft again.
import { randomUUID } from "node:crypto";
import { stopRun, type Desk } from "./lark/oncall.ts";
import type { Target } from "./lark/oncall-policy.ts";
import { autoSince, autoCandidates, claimMoment, manualWorked, recordMoment, simpleReply, answersThem, commentOf, markComment } from "./moments.ts";
import { answeredFrom } from "./trace.ts";
import { alike } from "./greetings.ts";
import { tell } from "./lark/notify.ts";
import { localeOf, type Locale } from "../i18n.ts";
import { hear, waitOf } from "./waiting.ts";

type Trouble = "ai" | "answered" | "changed" | "paused" | "session" | "pace" | "failed" | "unsure" | "stopped" | "late" | "slept" | "gone" | "unsupported";
/** queued: one of several that the user sent at once. The service sends them one after the other, also with the app closed. asked, writing: the AI. draft: the user. sending: ten seconds. go: the service may send. out: it does. */
export interface Answer { id: string; state: "asked" | "writing" | "draft" | "sending" | "queued" | "go" | "out"; /** To a New Year greeting. avoid: what came out too much like another one. alike: it did again. */ greet?: true; avoid?: string; alike?: true; line?: { at: number; after: number; tries: number }; at: number; target: Target; /** It answers this comment in WeChat Moments, which is kept under that id. target is the chat with whoever wrote it. */ comment?: string; auto?: number; run?: string; /** The last message that was read. */ upTo?: string; draft?: string; text?: string; why?: string; trouble?: Trouble }
export const UNDO_MS = 10_000;
const KEY = "answer:", COUNT = "answer-count", LATE_MS = 5_000, GO_MS = 15_000, ASKED_MS = 60_000, WRITE_MS = 180_000, OUT_MS = 180_000, /** WeChat may take minutes over one, and is asked once more. */ COMMENT_MS = 15 * 60_000, RUNS = 3, DAY = 86_400_000;

/** What it is by now: whoever was at it may be gone. */
function current(a: Answer, now: number): Answer {
  const age = now - a.at, back = (trouble?: Trouble): Answer => ({ ...a, state: "draft", run: undefined, trouble });
  if (a.state === "asked" && age > (a.greet ? 30 * 60_000 : ASKED_MS)) return back("stopped");
  if (a.state === "writing" && age > WRITE_MS + LATE_MS) return back("ai");
  if (a.state === "sending" && age > UNDO_MS + LATE_MS) return back();
  if (a.state === "go" && age > (a.line ? 2 * 60_000 : GO_MS)) return back("stopped");
  if (a.state === "out" && age > (a.comment ? COMMENT_MS : OUT_MS)) return back("unsure");
  return a;
}
const get = (desk: Desk, chat: string, now: number): Answer | undefined => { const a = desk.get<Answer | null>(KEY + chat); return a ? current(a, now) : undefined; };
/** Two processes write here: only what is still as it was read may be changed. */
function change(desk: Desk, chat: string, id: string, from: readonly Answer["state"][], now: number, more: Partial<Answer>): boolean {
  return desk.db.transaction(() => {
    const a = get(desk, chat, now);
    if (!a || a.id !== id || !from.includes(a.state)) return false;
    desk.set(KEY + chat, { ...a, at: now, ...more });
    return true;
  }).immediate();
}
/** How the drafts did: sent as they were, changed first, written without one, not used. Numbers only, on this computer. */
function count(desk: Desk, what: "asIs" | "changed" | "own" | "unused"): void {
  const n = desk.get<Record<string, number>>(COUNT) ?? {};
  desk.set(COUNT, { ...n, [what]: (n[what] ?? 0) + 1 });
}

/** The user shut this chat for the AI: nothing is written or sent there, also not when asked for. */
export const shutFor = (desk: Desk, chat: string): boolean => desk.isShut(commentOf(desk, chat)?.who ?? chat);
/** The user wants a draft, or another one. */
export function askAnswer(desk: Desk, chat: string, now: number, greet = false): boolean {
  const c = commentOf(desk, chat), w = c ? { scope: "person" as const, name: c.name, peer: c.who } : waitOf(desk, chat), old = get(desk, chat, now);
  // A comment that may be out already gets no second one.
  if (c && (c.unsure || c.done || c.drop || old?.trouble === "unsure")) return false;
  if (!w || shutFor(desk, chat) || (old && old.state !== "draft")) return false;
  const known = desk.plan().targets[c?.who ?? chat];
  desk.set(KEY + chat, { id: randomUUID(), state: "asked", at: now, ...(greet ? { greet: true as const } : {}), ...(c ? { comment: chat } : {}), target: { ...(known ?? { chat: c?.who ?? chat, scope: w.scope, name: w.name, ...(w.peer ? { peer: w.peer } : {}) }), since: now - 3 * DAY } } satisfies Answer);
  return true;
}
/** On-call wrote it by itself in a chat where the user sees everything first. What they are sending, or changed and took back, is left alone. */
export function showAnswer(desk: Desk, t: Target, upTo: string, draft: string, now: number): void {
  const old = get(desk, t.chat, now);
  if (old && (old.state !== "draft" || (old.text !== undefined && old.at >= (waitOf(desk, t.chat)?.mine ?? 0)))) return;
  desk.set(KEY + t.chat, { id: randomUUID(), state: "draft", at: now, target: { ...t, since: now - 3 * DAY }, upTo, draft } satisfies Answer);
}
/** The user pressed Send. The id of what goes out in ten seconds. */
export function pressAnswer(desk: Desk, chat: string, text: string, now: number): string | undefined {
  const a = get(desk, chat, now);
  if (a?.comment && (commentOf(desk, a.comment)?.unsure || !answersThem(desk) || a.trouble === "unsure")) return undefined;
  // Without a message that was read there is nothing to compare the chat with.
  return a?.upTo && text && !shutFor(desk, chat) && change(desk, chat, a.id, ["draft"], now, { state: "sending", auto: undefined, text, trouble: undefined }) ? a.id : undefined;
}
export function undoAnswer(desk: Desk, chat: string, now: number): boolean { const a = get(desk, chat, now); return !!a && change(desk, chat, a.id, ["sending", "queued"], now, { state: "draft", line: undefined }); }
/** The ten seconds are over. After a sleep of the Mac they were over long ago, and it is a draft. */
export function goAnswer(desk: Desk, chat: string, id: string, now: number): boolean { return change(desk, chat, id, ["sending"], now, { state: "go" }); }
export function dropAnswer(desk: Desk, chat: string, now: number): void {
  const a = get(desk, chat, now);
  if (!a || a.state === "out" || (a.state === "go" && !shutFor(desk, chat))) return;
  if (a.comment && a.trouble === "unsure") uncertainComment(desk, [desk], a);
  if (a.run) stopRun(a.run, desk.agent);
  if (a.draft && !a.comment) count(desk, "unused"); // whether a copied one was used cannot be seen
  desk.db.run("delete from local where k=?", [KEY + chat]);
}
export function answerView(desk: Desk, chat: string, now: number): { id: string; state: "writing" | "draft" | "sending" | "queued" | "out"; text: string; why: string; trouble: string; alike?: true } | undefined {
  const a = get(desk, chat, now);
  // One from before the user's last answer is for something else.
  if (!a || shutFor(desk, chat) || (a.state === "draft" && a.at < (waitOf(desk, chat)?.mine ?? 0))) return undefined;
  return { id: a.id, state: a.state === "asked" ? "writing" : a.state === "go" ? "out" : a.state, text: a.text ?? a.draft ?? "", why: a.why ?? "", trouble: a.trouble ?? "", ...(a.alike ? { alike: true as const } : {}) };
}
const all = (desk: Desk, now: number): Answer[] => (desk.db.query("select v from local where k glob 'answer:*' and v!='null'").all() as { v: string }[]).map((r) => current(JSON.parse(r.v) as Answer, now));
/** Changes whenever one does, for the app. */
export const answersNow = (desk: Desk, now: number): string => all(desk, now).map((a) => a.id + a.state + (a.trouble ?? "")).join();

// A send can outlive its process. Keep uncertainty on the comment itself:
// the user may dismiss a draft, and old drafts expire.
function uncertainComment(desk: Desk, desks: readonly Desk[], a: Answer): void {
  if (!a.comment || !a.text) return;
  const changed = desk.db.transaction(() => {
    const c = commentOf(desk, a.comment!);
    if (!c || c.done || c.unsure || desk.get<Answer>(KEY + a.comment)?.id !== a.id) return false;
    recordMoment(desk, a.comment!, a.text!, true);
    return true;
  }).immediate();
  if (!changed || !a.auto) return;
  const main = desks[0] ?? desk;
  const body = { zh: "朋友圈回复可能已发出，请到微信确认。不会重发。", en: "Check WeChat Moments. Delivery is uncertain and will not be retried.", ja: "モーメンツの返信を確認してください。再送しません。", es: "Comprueba la respuesta en Momentos. No se volverá a enviar." }[localeOf(main.get("locale"))];
  void tell(main, body, { tier: "fyi", title: "WeChat", body, id: "moment-" + a.id, open: { page: "chats" } }).catch(() => {});
}

/** What is to be done for the user in one app. */
export async function answers(desk: Desk, desks: readonly Desk[] = [desk]): Promise<void> {
  const paused = () => desk.stopping || desks.some(d => (d === desk || d === desks[0]) && (d.trial() || !!d.get("paused")));
  if (desk.app === "wechat" && !paused() && autoSince(desk)) {
    for (const c of autoCandidates(desk, Date.now())) desk.db.transaction(() => {
      if (commentOf(desk, c.id)?.claimed || !autoSince(desk)) return;
      claimMoment(desk, c.id);
      if (!get(desk, c.id, Date.now()) && askAnswer(desk, c.id, Date.now())) {
        desk.set(KEY + c.id, { ...get(desk, c.id, Date.now()), auto: autoSince(desk) });
      }
    }).immediate();
  }
  const list = all(desk, Date.now());
  let runs = list.filter((a) => a.state === "writing").length;
  await Promise.all(list.map(async (a) => {
    const t = a.target, chat = a.comment ?? t.chat, c = a.comment === undefined ? undefined : commentOf(desk, a.comment), put = (from: Answer["state"], more: Partial<Answer>) => change(desk, chat, a.id, [from], Date.now(), more);
    if (a.state === "draft") {
      if (a.comment && a.trouble === "unsure" && !c?.unsure) uncertainComment(desk, desks, a);
      if (Date.now() - a.at > 7 * DAY) desk.db.run("delete from local where k=? and json_extract(v, '$.id')=?", [KEY + chat, a.id]);
      return;
    }
    if (shutFor(desk, chat)) { dropAnswer(desk, chat, Date.now()); return; }
    if (a.state === "queued") return; // sendInTurn
    if (!desk.api.owner) try { desk.ready(); } catch { return; }
    if (a.auto && a.state === "asked" && (paused() || autoSince(desk) !== a.auto)) {
      put("asked", { state: "draft", auto: undefined, trouble: "stopped" });
      return;
    }
    if (a.state === "asked" && runs < RUNS) {
      runs++;
      if (!put("asked", { state: "writing" })) return;
      try {
        const got = c ? await desk.beginRemark(t, c) : await desk.beginDraft(t, a.greet && { avoid: a.avoid });
        if (!got) { put("writing", { state: "draft", trouble: "answered" }); return; }
        if (!put("writing", got.run ? got : { ...got, state: "draft", trouble: "ai" }) && got.run) stopRun(got.run, desk.agent);
      } catch { put("writing", { state: "draft", trouble: "ai" }); }
    } else if (a.state === "writing" && a.run) {
      try {
        const got = await desk.takeDraft(t, a.run);
        const twin = a.greet && !!got?.text && desks.some((d) => all(d, Date.now()).some((x) => x.id !== a.id && x.greet && alike(x.text ?? x.draft ?? "", got.text!)));
        // Nobody gets the sentence of somebody else: once more, and then the user is told.
        if (got?.text && twin && a.avoid === undefined) put("writing", { state: "asked", run: undefined, avoid: got.text });
        else if (got?.text && a.auto && c && !got.why && simpleReply(got.text) && autoSince(desk) === a.auto && !paused())
          put("writing", { state: "go", run: undefined, draft: got.text, text: got.text });
        else if (got) put("writing", { state: "draft", run: undefined, draft: got.text ?? undefined, why: got.why, ...(twin ? { alike: true as const } : {}) });
        else if (Date.now() - a.at > WRITE_MS) throw Error("Too long");
      } catch { stopRun(a.run, desk.agent); put("writing", { state: "draft", run: undefined, trouble: "ai" }); }
    } else if (a.state === "go") {
      if (a.auto && (paused() || !c || c.done || c.drop || c.unsure || c.owner !== desk.api.owner ||
        autoSince(desk) !== a.auto || !answersThem(desk) || !simpleReply(a.text ?? ""))) {
        put("go", { state: "draft", auto: undefined, trouble: "stopped" });
        return;
      }
      if (!put("go", { state: "out" })) return;
      if (a.comment !== undefined) {
        if (!c?.owner || c.owner !== desk.api.owner || c.owner !== desk.plan()?.owner || c.done || c.drop || c.unsure || !desk.api.answerComment) {
          put("out", { state: "draft", trouble: "failed" });
          return;
        }
        const how = desk.get("paused") ? "paused" : await desk.api.answerComment(c, a.text!, a.id).catch(() => "unsure" as const);
        if (how === "unsure") uncertainComment(desk, desks, a);
        if (how !== "sent") { put("out", { state: "draft", trouble: how }); return; }
        if (a.auto) recordMoment(desk, a.comment, a.text!, false);
        else { manualWorked(desk, c.owner); markComment(desk, a.comment, { done: true }); }
        desk.db.run("delete from local where k=?", [KEY + chat]);
        return;
      }
      const { trouble, upTo } = await desk.press(t, a.upTo!, a.text!, a.id, () => {});
      // It certainly did not go out: a little later once more.
      if (a.line && (trouble === "paused" || trouble === "pace" || trouble === "failed") && a.line.tries < TRIES) { put("out", { state: "queued", line: { ...a.line, tries: a.line.tries + (trouble === "failed" ? 1 : 0), after: Date.now() + 5 * 60_000 } }); return; }
      if (trouble && trouble !== "answered") { put("out", { state: "draft", line: undefined, trouble, ...(upTo ? { upTo } : {}) }); return; }
      if (!trouble) {
        answeredFrom(desk, chat, Date.now());
        count(desk, a.draft === undefined ? "own" : a.text === a.draft ? "asIs" : "changed");
        const w = waitOf(desk, chat);
        // Its own time is not known yet; whatever comes after what waited shows again.
        if (w) hear(desk, [{ chat, scope: t.scope, name: t.name, mine: true, who: "", text: "", ...(a.greet ? { wished: true as const } : {}), type: "text", at: w.at + 1 }]);
      }
      desk.db.run("delete from local where k=?", [KEY + chat]);
    }
  }));
}
export async function followAnswers(main: Desk): Promise<void> {
  const busy = new Set<Desk>();
  // A slow app holds up no other one.
  for (; !main.stopping; await Bun.sleep(1_000)) { sendInTurn(main); for (const d of [main, ...main.others]) if (!busy.has(d) && d.plan()) { busy.add(d); void answers(d, [main, ...main.others]).catch(() => {}).finally(() => busy.delete(d)); } }
}

/** Several that the user sent at once: one after the other, so many an hour in each app, until ten in the evening. start: after
 *  the ten seconds. seen: when the service last looked, to know that the Mac slept. */
interface Line { start: number; until: number; seen: number }
const LINE = "greet-line", SENT = "greet-sent", HOUR = 3_600_000, TRIES = 6, SLEPT_MS = 30 * 60_000;
export const LINE_GAP_MS = 15_000, LINE_HOUR = 20;
const sentOf = (d: Desk, now: number): number[] => (d.get<number[]>(SENT) ?? []).filter((at) => at > now - HOUR);
const lined = (d: Desk, now: number): Answer[] => all(d, now).filter((a) => a.state === "queued").sort((a, b) => a.line!.at - b.line!.at);
/** Ten in the evening, and an hour at least for whoever sends them later than that. */
export function lineEnds(now: number): number { const d = new Date(now); d.setHours(22, 0, 0, 0); return Math.max(d.getTime(), now + HOUR); }
/** The user sent these. How many wait in line now. */
export function sendLine(main: Desk, list: readonly { desk: Desk; chat: string; text: string }[], now: number): number {
  let n = 0;
  for (const { desk, chat, text } of list) {
    const a = get(desk, chat, now);
    if (a?.upTo && !a.comment && text && !shutFor(desk, chat) && change(desk, chat, a.id, ["draft"], now, { state: "queued", text, trouble: undefined, line: { at: now + n, after: now + UNDO_MS, tries: 0 } })) n++;
  }
  const was = main.get<Line | null>(LINE);
  if (n > 0) main.set(LINE, { start: was?.start ?? now + UNDO_MS, until: lineEnds(now), seen: now } satisfies Line);
  return n;
}
/** All that did not go out are drafts again. */
export function stopLine(main: Desk, now: number, trouble?: Trouble): number {
  let n = 0;
  for (const d of [main, ...main.others]) for (const a of lined(d, now)) if (change(d, a.target.chat, a.id, ["queued"], now, { state: "draft", line: undefined, trouble })) n++;
  main.set(LINE, null);
  return n;
}
/** left: how many still go out. by: about when the last one does. soon: until then all of them can be taken back. */
export function lineView(main: Desk, now: number): { left: number; by: number; soon?: number } | undefined {
  const line = main.get<Line | null>(LINE);
  if (!line) return undefined;
  const each = [main, ...main.others].map((d) => ({ d, n: lined(d, now).length })), left = each.reduce((s, x) => s + x.n, 0);
  if (left === 0) return undefined;
  const by = Math.max(...each.filter((x) => x.n > 0).map(({ d, n }) => {
    const sent = [...sentOf(d, now)].sort((a, b) => a - b);
    let at = Math.max(now, line.start);
    for (let i = 0; i < n; i++) { const full = sent.length >= LINE_HOUR ? sent[sent.length - LINE_HOUR]! + HOUR : 0; at = Math.max(at, full, (sent.at(-1) ?? 0) + LINE_GAP_MS); sent.push(at); }
    return at;
  }));
  return { left, by: Math.min(by, line.until), ...(now < line.start ? { soon: line.start } : {}) };
}
const unsent: Record<Locale, { title: string; late: (n: number) => string; slept: (n: number) => string }> = {
  zh: { title: "祝福没发完", late: (n) => "还有 " + n + " 条到点没发，已经改回草稿", slept: (n) => "电脑睡着了，有 " + n + " 条没发，已经改回草稿" },
  en: { title: "Not all greetings went out", late: (n) => n + " did not go out in time and are drafts again", slept: (n) => "The Mac was asleep. " + n + " did not go out and are drafts again" },
  ja: { title: "送れなかった挨拶があります", late: (n) => n + " 件は時間までに送れず、下書きに戻しました", slept: (n) => "Mac がスリープしていたため " + n + " 件は送らず、下書きに戻しました" },
  es: { title: "No salieron todas las felicitaciones", late: (n) => n + " no salieron a tiempo y vuelven a ser borradores", slept: (n) => "El Mac estaba en reposo. " + n + " no salieron y vuelven a ser borradores" },
};
export function sendInTurn(main: Desk, now = Date.now()): void {
  const line = main.get<Line | null>(LINE);
  if (!line) return;
  const desks = [main, ...main.others], waits = desks.filter((d) => lined(d, now).length > 0);
  if (waits.length === 0) { if (!desks.some((d) => all(d, now).some((a) => a.line))) main.set(LINE, null); else if (now - line.seen > 30_000) main.set(LINE, { ...line, seen: now }); return; }
  const over = now - line.seen > SLEPT_MS ? "slept" : now >= line.until ? "late" : undefined;
  if (over) {
    const n = stopLine(main, now, over), w = unsent[localeOf(main.get("locale"))];
    if (n > 0) void tell(main, w.title + ": " + w[over](n), { tier: "fyi", title: w.title, body: w[over](n), id: "greet-line", open: { page: "chats" } }).catch(() => {});
    return;
  }
  if (now - line.seen > 30_000) main.set(LINE, { ...line, seen: now });
  for (const d of waits) {
    const sent = sentOf(d, now);
    if (d.get("paused") || !d.plan() || sent.length >= LINE_HOUR || now - Math.max(0, ...sent) < LINE_GAP_MS || all(d, now).some((a) => a.state === "go" || a.state === "out")) continue;
    const a = lined(d, now).find((x) => x.line!.after <= now);
    if (a && change(d, a.target.chat, a.id, ["queued"], now, { state: "go" })) d.set(SENT, [...sent, now]);
  }
}
