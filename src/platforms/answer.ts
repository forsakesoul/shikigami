// An answer that the user asks for in the app, reads and sends themselves, in any chat that waits. The app writes down what they
// want, and the service does it: only that one reads chats, starts an AI and sends. The ten seconds to take a message back run in
// the app's own process. If that ends first, or the Mac sleeps, nothing was sent and the text is a draft again.
import { randomUUID } from "node:crypto";
import { stopRun, type Desk } from "./lark/oncall.ts";
import type { Target } from "./lark/oncall-policy.ts";
import { commentOf, markComment } from "./moments.ts";
import { answeredFrom } from "./trace.ts";
import { hear, waitOf } from "./waiting.ts";

type Trouble = "ai" | "answered" | "changed" | "paused" | "session" | "pace" | "failed" | "unsure" | "stopped";
/** asked, writing: the AI. draft: the user. sending: ten seconds. go: the service may send. out: it does. */
export interface Answer { id: string; state: "asked" | "writing" | "draft" | "sending" | "go" | "out"; at: number; target: Target; /** It answers this comment in WeChat Moments, which is kept under that id. target is the chat with whoever wrote it. */ comment?: string; run?: string; /** The last message that was read. */ upTo?: string; draft?: string; text?: string; why?: string; trouble?: Trouble }
export const UNDO_MS = 10_000;
const KEY = "answer:", COUNT = "answer-count", LATE_MS = 5_000, GO_MS = 15_000, ASKED_MS = 60_000, WRITE_MS = 180_000, OUT_MS = 180_000, RUNS = 3, DAY = 86_400_000;

/** What it is by now: whoever was at it may be gone. */
function current(a: Answer, now: number): Answer {
  const age = now - a.at, back = (trouble?: Trouble): Answer => ({ ...a, state: "draft", run: undefined, trouble });
  if (a.state === "asked" && age > ASKED_MS) return back("stopped");
  if (a.state === "writing" && age > WRITE_MS + LATE_MS) return back("ai");
  if (a.state === "sending" && age > UNDO_MS + LATE_MS) return back();
  if (a.state === "go" && age > GO_MS) return back("stopped");
  if (a.state === "out" && age > OUT_MS) return back("unsure");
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
export function askAnswer(desk: Desk, chat: string, now: number): boolean {
  const c = commentOf(desk, chat), w = c ? { scope: "person" as const, name: c.name, peer: c.who } : waitOf(desk, chat), old = get(desk, chat, now);
  // A comment that may be out already gets no second one.
  if (c && (c.done || c.drop || old?.trouble === "unsure")) return false;
  if (!w || shutFor(desk, chat) || (old && old.state !== "draft")) return false;
  const known = desk.plan().targets[c?.who ?? chat];
  desk.set(KEY + chat, { id: randomUUID(), state: "asked", at: now, ...(c ? { comment: chat } : {}), target: { ...(known ?? { chat: c?.who ?? chat, scope: w.scope, name: w.name, ...(w.peer ? { peer: w.peer } : {}) }), since: now - 3 * DAY } } satisfies Answer);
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
  if (a?.comment && (!desk.api.answerComment || a.trouble === "unsure")) return undefined;
  // Without a message that was read there is nothing to compare the chat with.
  return a?.upTo && text && !shutFor(desk, chat) && change(desk, chat, a.id, ["draft"], now, { state: "sending", text, trouble: undefined }) ? a.id : undefined;
}
export function undoAnswer(desk: Desk, chat: string, now: number): boolean { const a = get(desk, chat, now); return !!a && change(desk, chat, a.id, ["sending"], now, { state: "draft" }); }
/** The ten seconds are over. After a sleep of the Mac they were over long ago, and it is a draft. */
export function goAnswer(desk: Desk, chat: string, id: string, now: number): boolean { return change(desk, chat, id, ["sending"], now, { state: "go" }); }
export function dropAnswer(desk: Desk, chat: string, now: number): void {
  const a = get(desk, chat, now);
  if (!a || a.state === "out" || (a.state === "go" && !shutFor(desk, chat))) return;
  if (a.run) stopRun(a.run, desk.agent);
  if (a.draft && !a.comment) count(desk, "unused"); // whether a copied one was used cannot be seen
  desk.db.run("delete from local where k=?", [KEY + chat]);
}
export function answerView(desk: Desk, chat: string, now: number): { id: string; state: "writing" | "draft" | "sending" | "out"; text: string; why: string; trouble: string } | undefined {
  const a = get(desk, chat, now);
  // One from before the user's last answer is for something else.
  if (!a || shutFor(desk, chat) || (a.state === "draft" && a.at < (waitOf(desk, chat)?.mine ?? 0))) return undefined;
  return { id: a.id, state: a.state === "asked" ? "writing" : a.state === "go" ? "out" : a.state, text: a.text ?? a.draft ?? "", why: a.why ?? "", trouble: a.trouble ?? "" };
}
const all = (desk: Desk, now: number): Answer[] => (desk.db.query("select v from local where k glob 'answer:*' and v!='null'").all() as { v: string }[]).map((r) => current(JSON.parse(r.v) as Answer, now));
/** Changes whenever one does, for the app. */
export const answersNow = (desk: Desk, now: number): string => all(desk, now).map((a) => a.id + a.state + (a.trouble ?? "")).join();

/** What is to be done for the user in one app. */
export async function answers(desk: Desk): Promise<void> {
  const list = all(desk, Date.now());
  let runs = list.filter((a) => a.state === "writing").length;
  await Promise.all(list.map(async (a) => {
    const t = a.target, chat = a.comment ?? t.chat, c = a.comment === undefined ? undefined : commentOf(desk, a.comment), put = (from: Answer["state"], more: Partial<Answer>) => change(desk, chat, a.id, [from], Date.now(), more);
    if (a.state === "draft") { if (Date.now() - a.at > 7 * DAY) desk.db.run("delete from local where k=?", [KEY + chat]); return; }
    if (shutFor(desk, chat)) { dropAnswer(desk, chat, Date.now()); return; }
    if (!desk.api.owner) try { desk.ready(); } catch { return; }
    if (a.state === "asked" && runs < RUNS) {
      runs++;
      if (!put("asked", { state: "writing" })) return;
      try {
        const got = c ? await desk.beginRemark(t, c) : await desk.beginDraft(t);
        if (!got) { put("writing", { state: "draft", trouble: "answered" }); return; }
        if (!put("writing", got.run ? got : { ...got, state: "draft", trouble: "ai" }) && got.run) stopRun(got.run, desk.agent);
      } catch { put("writing", { state: "draft", trouble: "ai" }); }
    } else if (a.state === "writing" && a.run) {
      try {
        const got = await desk.takeDraft(t, a.run);
        if (got) put("writing", { state: "draft", run: undefined, draft: got.text ?? undefined, why: got.why });
        else if (Date.now() - a.at > WRITE_MS) throw Error("Too long");
      } catch { stopRun(a.run, desk.agent); put("writing", { state: "draft", run: undefined, trouble: "ai" }); }
    } else if (a.state === "go") {
      if (!put("go", { state: "out" })) return;
      if (a.comment !== undefined) {
        const how = desk.get("paused") ? "paused" : !c || !desk.api.answerComment || desk.api.owner !== desk.plan().owner ? "failed" : await desk.api.answerComment(c, a.text!, a.id).catch(() => "unsure" as const);
        if (how !== "sent") { put("out", { state: "draft", trouble: how }); return; }
        markComment(desk, a.comment, { done: true });
        desk.db.run("delete from local where k=?", [KEY + chat]);
        return;
      }
      const { trouble, upTo } = await desk.press(t, a.upTo!, a.text!, a.id, () => {});
      if (trouble && trouble !== "answered") { put("out", { state: "draft", trouble, ...(upTo ? { upTo } : {}) }); return; }
      if (!trouble) {
        answeredFrom(desk, chat, Date.now());
        count(desk, a.draft === undefined ? "own" : a.text === a.draft ? "asIs" : "changed");
        const w = waitOf(desk, chat);
        // Its own time is not known yet; whatever comes after what waited shows again.
        if (w) hear(desk, [{ chat, scope: t.scope, name: t.name, mine: true, who: "", text: "", type: "text", at: w.at + 1 }]);
      }
      desk.db.run("delete from local where k=?", [KEY + chat]);
    }
  }));
}
export async function followAnswers(main: Desk): Promise<void> {
  const busy = new Set<Desk>();
  // A slow app holds up no other one.
  for (; !main.stopping; await Bun.sleep(1_000)) for (const d of [main, ...main.others]) if (!busy.has(d) && d.plan()) { busy.add(d); void answers(d).catch(() => {}).finally(() => busy.delete(d)); }
}
