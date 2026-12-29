// DingTalk's message events, used only as a doorbell: an event says that a chat has something new, and the chat is then
// read as usual (chat.ts). Events are missed, repeated and lost while offline, and the user's own messages come as events
// too, so nothing is decided from one and no text of it is kept.
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { hostname } from "node:os";
import type { Watch } from "../../wake.ts";
import type { Ears } from "../../wake-cli.ts";
import { DINGTALK_CHAT_RE } from "./chat.ts";
import { childEnv, deepFind } from "./dws.ts";

/** A chat with a working stream is still read this often, for what the stream missed. */
const READ_MS = 60_000;
/** The history may show a message a little later than its event. */
const LAG_MS = 4_000;
/** Every group takes a process of its own (some 30 MB). Further ones are read as often as without events. */
const MAX_GROUPS = 3;
/** dws holds a failed subscription back for up to an hour and must not be pushed. */
const AGAIN_MS = [60_000, 300_000, 3_600_000];
const STEADY_MS = 60_000;

const DIRECT = "direct";
/** Stands for every direct chat, those that nobody named too. */
export const ANY = "*";
/** `every`: listen to all direct chats, for rest(ANY, …). */
export type DingtalkEars = Omit<Ears, "follow"> & { follow(watches: readonly Watch[], every?: boolean): void };
interface Stream { child?: ChildProcess; ready?: number; nextAt: number; failures: number }

/** Without a name of its own, two computers with one account take events from each other. */
export const sourceId = (host = hostname()): string => "shikigami-" + createHash("sha256").update(host).digest("hex").slice(0, 10);

export function listenDingtalk(c: { bin: string; env: NodeJS.ProcessEnv; log: (line: string) => void; ring: () => void; /** The dws account to listen for, else the current one. */ profile?: string; now?: () => number; start?: typeof spawn }): DingtalkEars {
  const now = c.now ?? Date.now, start = c.start ?? spawn;
  const env = { ...childEnv(c.bin, c.env), DWS_STREAM_SOURCE_ID: c.env.DWS_STREAM_SOURCE_ID || sourceId() };
  const streams = new Map<string, Stream>(), heard = new Map<string, number>(), timers = new Set<ReturnType<typeof setTimeout>>();
  /** chat → the stream that covers it. */
  let covers = new Map<string, string>(), stopped = false;

  const ringIn = (ms: number) => { const t = setTimeout(() => { timers.delete(t); c.ring(); }, ms); timers.add(t); };
  const event = (line: string) => {
    let chat: unknown;
    try { chat = deepFind(JSON.parse(line), ["conversation_id", "openConversationId", "conversationId"]); } catch { return; }
    if (typeof chat !== "string" || !(covers.has(chat) || covers.has(ANY))) return;
    if (covers.has(chat)) heard.set(chat, now());
    if (covers.has(ANY)) heard.set(ANY, now());
    if (timers.size === 0) { ringIn(500); ringIn(LAG_MS + 500); }
  };
  const open = (key: string, s: Stream) => {
    const target = key === DIRECT ? ["--kind", "all-direct"] : ["--kind", "group", "--chat-id", key];
    // dws ends by itself when its standard input closes, so it never outlives the poller.
    const child = start(c.bin, ["event", "+listen-im", ...target, ...(c.profile ? ["--profile", c.profile] : [])], { env, stdio: ["pipe", "pipe", "pipe"] });
    s.child = child;
    let out = "", err = "", ended = false;
    child.stdin!.on("error", () => { /* it is gone */ });
    child.stdout!.on("data", (d: Buffer) => { out += d.toString("utf8"); const lines = out.split("\n"); out = lines.pop()!.slice(-1_000_000); lines.forEach(event); });
    child.stderr!.on("data", (d: Buffer) => {
      err = (err + d.toString("utf8")).slice(-4000);
      if (s.child === child && s.ready === undefined && err.includes("[event] ready")) { s.ready = now(); c.log("events: listening to " + key); }
    });
    const end = (code: number | null) => {
      if (ended) return;
      ended = true;
      if (s.child !== child) return;
      s.failures = s.ready !== undefined && now() - s.ready >= STEADY_MS ? 0 : s.failures + 1;
      const wait = AGAIN_MS[Math.min(Math.max(s.failures, 1), AGAIN_MS.length) - 1]!;
      delete s.child; delete s.ready;
      s.nextAt = now() + wait;
      if (!stopped) c.log("events: " + key + " ended (" + code + "), again in " + wait / 1000 + " s; its chats are read as usual meanwhile" + (code ? ": " + (err.trim().split("\n").at(-1) ?? "").slice(0, 200) : ""));
    };
    child.on("error", () => end(127));
    child.on("close", end);
  };
  const close = (s: Stream): Promise<void> => new Promise((resolve) => {
    const child = s.child;
    delete s.child; delete s.ready;
    if (child === undefined || child.exitCode !== null) { resolve(); return; }
    // Never SIGKILL: that would leave the subscription behind on DingTalk's side.
    const t = setTimeout(resolve, 3000);
    child.on("close", () => { clearTimeout(t); resolve(); });
    child.stdin!.end();
    child.kill("SIGTERM");
  });

  return {
    follow(watches: readonly Watch[], every = false) {
      if (stopped) return;
      const mine = watches.filter((w) => w.as === "user" && DINGTALK_CHAT_RE.test(w.chat));
      const groups = [...new Set(mine.filter((w) => w.p2p === false).sort((a, b) => b.created - a.created).map((w) => w.chat))].slice(0, MAX_GROUPS);
      covers = new Map([...mine.filter((w) => w.p2p === true).map((w) => [w.chat, DIRECT] as const), ...groups.map((g) => [g, g] as const)]);
      if (every) covers.set(ANY, DIRECT);
      const wanted = new Set(covers.values());
      for (const chat of heard.keys()) if (!covers.has(chat)) heard.delete(chat);
      for (const [key, s] of streams) if (!wanted.has(key)) { streams.delete(key); void close(s); }
      for (const key of wanted) {
        const s = streams.get(key) ?? { nextAt: 0, failures: 0 };
        streams.set(key, s);
        if (s.child === undefined && now() >= s.nextAt) open(key, s);
      }
    },
    rest(chat, read) {
      if ((heard.get(chat) ?? -Infinity) + LAG_MS > read) return false;
      const ready = streams.get(covers.get(chat) ?? "")?.ready;
      // Read since the stream began, and not long ago.
      return ready !== undefined && read >= ready && now() - read < READ_MS ? true : undefined;
    },
    async stop() {
      stopped = true;
      for (const t of timers) clearTimeout(t);
      await Promise.all([...streams.values()].map(close));
    },
  };
}
