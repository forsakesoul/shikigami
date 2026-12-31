// The first draft, at the last step of the set-up in the app: for a message that is there already, or a made-up one. The user only
// reads it. It cannot be sent, is in no list of drafts and is not counted. As with answer.ts the app writes down what is wanted,
// and the service does it: only that one reads chats and starts an AI.
import { randomUUID } from "node:crypto";
import { localeOf, type Locale } from "../i18n.ts";
import { messageTime } from "../wake.ts";
import { stopRun, type Desk } from "./lark/oncall.ts";
import { readable, type Target } from "./lark/oncall-policy.ts";
import { onlyThanks } from "./waiting.ts";

/** look: a message is looked for. ready: it is shown. asked, writing: the AI. draft: the user reads it. */
export interface Try {
  id: string; state: "look" | "ready" | "asked" | "writing" | "draft"; at: number;
  /** The desk and chat it is from; neither for a made-up one. */
  ref?: string; target?: Target; message?: string; name: string; text: string; when: number;
  run?: string; draft?: string; why?: string; trouble?: "ai" | "stopped";
  /** What was shown before. */
  past: string[];
}
const KEY = "try-one", DAY = 86_400_000, LOOK_MS = 20_000, ASKED_MS = 60_000, WRITE_MS = 180_000, SLOW_MS = 30_000, CHATS = 8;
/** Apps people work in. In the others only chats that the user picked are looked at. */
const WORK: readonly string[] = ["lark", "dingtalk", "slack"];
const MADE: Record<Locale, string> = {
  zh: "周五的评审能不能提前到周四下午？", en: "Could we move Friday's review to Thursday afternoon?",
  ja: "金曜のレビューを木曜の午後に早められますか？", es: "¿Podemos adelantar la revisión del viernes al jueves por la tarde?",
};
const made = (main: Desk, now: number): Partial<Try> => ({ state: "ready", ref: undefined, target: undefined, message: undefined, name: "", text: MADE[localeOf(main.get("locale"))], when: now });

/** What it is by now: whoever was at it may be gone. */
function current(main: Desk, now: number): Try | undefined {
  const t = main.get<Try | null>(KEY), age = now - (t?.at ?? 0);
  if (!t) return undefined;
  if (t.state === "look" && age > LOOK_MS) return { ...t, ...made(main, now) };
  if ((t.state === "asked" && age > ASKED_MS) || (t.state === "writing" && age > WRITE_MS + 5_000)) return { ...t, state: "draft", run: undefined, trouble: "stopped" };
  return t;
}
/** Two processes write here: only what is still as it was read may be changed. */
function change(main: Desk, id: string, from: Try["state"], now: number, more: Partial<Try>): boolean {
  return main.db.transaction(() => {
    const t = current(main, now);
    if (!t || t.id !== id || t.state !== from) return false;
    main.set(KEY, { ...t, at: now, ...more });
    return true;
  }).immediate();
}

/** The user got to the last step, or wants another message. */
export function startTry(main: Desk, now: number, another = false): boolean {
  const old = current(main, now);
  if (another && old?.state !== "ready" && old?.state !== "draft") return false;
  if (old?.run) stopRun(old.run, main.agent);
  // After the made-up one it begins again with the first.
  const past = another && old?.message ? [...old.past, old.message] : [];
  main.set(KEY, { id: randomUUID(), state: "look", at: now, name: "", text: "", when: now, past } satisfies Try);
  return true;
}
/** Also once more, where nothing was written. */
export function askTry(main: Desk, now: number): boolean {
  const t = current(main, now);
  return !!t && (t.state === "ready" || t.trouble !== undefined) && change(main, t.id, t.state, now, { state: "asked", trouble: undefined });
}
export function endTry(main: Desk): void {
  const t = main.get<Try | null>(KEY);
  if (t?.run) stopRun(t.run, main.agent);
  if (t) main.db.run("delete from local where k=?", [KEY]);
}
export function tryView(main: Desk, now: number) {
  const t = current(main, now);
  if (!t) return undefined;
  const state = t.state === "asked" ? "reading" : t.state === "writing" ? (t.run ? "writing" : "reading") : t.state;
  return { name: t.name, text: t.text, ...(t.target ? { app: (t.ref ?? "").split("~")[0] } : { made: true }), at: new Date(t.when).toISOString(), state, draft: t.draft ?? "", why: t.why ?? "", trouble: t.trouble ?? "", ...((t.state === "asked" || t.state === "writing") && now - t.at > SLOW_MS ? { slow: true } : {}) };
}
/** Changes whenever the app has something new to show. */
export const tryNow = (main: Desk, now: number): string => { const v = tryView(main, now); return v ? [v.state, v.text, v.slow].join() : ""; };

type Found = Pick<Try, "ref" | "target" | "message" | "name" | "text" | "when">;
/** The newest message for the user in one chat. In a group nobody knows whom a sentence is for: only a question counts there. */
async function newest(d: Desk, t: Target, past: readonly string[], now: number): Promise<Found | undefined> {
  const owner = d.plan().owner, { messages } = await d.api.read({ ...t, since: now - 7 * DAY }, true);
  for (const m of messages) {
    const when = messageTime(m);
    if (!m.message_id || when === null || !m.sender?.id || m.sender.id === owner || (m.sender.sender_type ?? "user") !== "user" || !readable(m) || past.includes(m.message_id)) continue;
    if (t.scope === "group" ? !/[?？]/.test(m.content!) : onlyThanks(m.msg_type ?? "text", m.content!)) continue;
    return { ref: d.ref, target: t, message: m.message_id, name: t.scope === "group" ? [m.sender.name, t.name].filter(Boolean).join(" · ") : t.name, text: m.content!.trim().slice(0, 300), when };
  }
  return undefined;
}
/** Work first, then what is a question, then the newest. */
async function find(main: Desk, past: readonly string[], now: number): Promise<Found | undefined> {
  const list = [main, ...main.others].filter((d) => d.plan()).flatMap((d) => {
    const p = d.plan(), chats = new Map(Object.values(p.targets).filter((t) => !t.assignment).map((t) => [t.chat, t]));
    // Under "cover all" nobody was picked: those who wrote last.
    if (WORK.includes(d.app) && p.allSince > 0)
      for (const { v } of d.db.query("select v from local where k glob 'waits:*' and v!='null' order by json_extract(v,'$.at') desc limit ?").all(CHATS) as { v: string }[]) {
        const w = JSON.parse(v) as { chat: string; scope: Target["scope"]; name: string; peer?: string };
        if (!chats.has(w.chat)) chats.set(w.chat, { chat: w.chat, scope: w.scope, name: w.name, ...(w.peer ? { peer: w.peer } : {}), since: now } as Target);
      }
    return [...chats.values()].filter((t) => !d.isShut(t.chat) && !p.excluded.includes(t.chat)).slice(0, CHATS).map((t) => ({ d, t }));
  });
  const found = (await Promise.all(list.map(async ({ d, t }) => {
    try { if (!d.api.owner) d.ready(); return d.api.owner === d.plan().owner ? await newest(d, t, past, now) : undefined; } catch { return undefined; }
  }))).filter((x) => x !== undefined);
  const rank = (x: Found) => Number(WORK.includes(x.ref!.split("~")[0]!)) * 2 + Number(/[?？]/.test(x.text));
  return found.sort((a, b) => rank(b) - rank(a) || b.when - a.when)[0];
}

/** What is to be done for it now. */
export async function tryOut(main: Desk): Promise<void> {
  const t = current(main, Date.now());
  if (!t) return;
  const put = (from: Try["state"], more: Partial<Try>) => change(main, t.id, from, Date.now(), more), d = t.target ? [main, ...main.others].find((x) => x.ref === t.ref) : main;
  if (t.state === "look") {
    const found = await find(main, t.past, Date.now()).catch(() => undefined);
    put("look", found ? { ...found, state: "ready" } : made(main, Date.now()));
  } else if (t.state === "asked") {
    if (!put("asked", { state: "writing" })) return;
    try {
      const run = await d!.beginTry(t.target, t.message ?? "", t.text);
      if (!put("writing", { run })) stopRun(run, main.agent);
    } catch { put("writing", { state: "draft", trouble: "ai" }); }
  } else if (t.state === "writing" && t.run) {
    try {
      const got = await d!.takeTry(t.target, t.message ?? "", t.run);
      if (got) put("writing", { state: "draft", run: undefined, draft: got.text ?? undefined, why: got.why });
      else if (Date.now() - t.at > WRITE_MS) throw Error("Too long");
    } catch { stopRun(t.run, main.agent); put("writing", { state: "draft", run: undefined, trouble: "ai" }); }
  }
}
export async function followTry(main: Desk): Promise<void> {
  for (; !main.stopping; await Bun.sleep(1_000)) await tryOut(main).catch(() => {});
}
