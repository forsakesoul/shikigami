// Slack's message events over Socket Mode: a connection from here, so no public address is needed. Like DingTalk's they are
// a doorbell. While reading is rationed (oncall-slack.ts) they also carry what was written, as long as the line never broke.
import { existsSync } from "node:fs";
import { ANY, type TalkEars } from "../../wake-cli.ts";
import type { CliRun } from "../types.ts";
import { SLACK_CHAT_RE, slackJson } from "./chat.ts";

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
/** A chat with a working line is still read this often. */
const READ_MS = 60_000;
/** The history may show a message a little later than its event. */
const LAG_MS = 2_000;
const AGAIN_MS = [2_000, 10_000, 60_000, 300_000];
const PING_MS = 30_000;

export interface SlackEars extends TalkEars {
  /** Has the line held since then? */
  unbroken(since: number): boolean;
}

export function listenSlack(c: { /** With the App-Level Token. */ run: CliRun; tokenFile: string; team: string; ring: () => void; message: (event: Json) => void; log: (line: string) => void; now?: () => number; again?: readonly number[] }): SlackEars {
  const now = c.now ?? Date.now, again = c.again ?? AGAIN_MS, heard = new Map<string, number>(), timers = new Set<ReturnType<typeof setTimeout>>();
  let line: WebSocket | undefined, since: number | undefined, opening = false, stopped = false, wanted = false, failures = 0, nextAt = 0;

  const later = (ms: number, f: () => void) => { const t = setTimeout(() => { timers.delete(t); f(); }, ms); timers.add(t); };
  const event = (payload: Json) => {
    const e = isObject(payload.event) ? payload.event : {};
    // Only of the workspace that is connected. A colleague may use the same app: a chat of theirs is not readable here, and is left out when read.
    if (e.type !== "message" || payload.team_id !== c.team || typeof e.channel !== "string" || !SLACK_CHAT_RE.test(e.channel)) return;
    heard.set(e.channel, now());
    heard.set(ANY, now());
    if (heard.size > 500) heard.delete(heard.keys().next().value!);
    c.message(e);
    if (timers.size === 0) { later(300, c.ring); later(LAG_MS + 300, c.ring); }
  };
  const lost = (ws: WebSocket, why: string) => {
    if (line !== ws) return;
    line = undefined;
    since = undefined;
    failures++;
    const wait = again[Math.min(failures, again.length) - 1]!;
    nextAt = now() + wait;
    if (stopped) return;
    c.log("events: the line ended (" + why + "), again in " + wait / 1000 + " s; chats are read as usual meanwhile");
    later(wait, () => void open());
  };
  /** old: the line that is about to be ended by Slack. The new one takes over before it goes. */
  const open = async (old?: WebSocket): Promise<void> => {
    if (stopped || opening || !wanted || (line !== undefined && line !== old) || (old === undefined && now() < nextAt)) return;
    if (!existsSync(c.tokenFile)) return;
    opening = true;
    try {
      const r = slackJson(await c.run(["apps.connections.open"]));
      const url = r.ok && typeof r.value.url === "string" ? r.value.url : "";
      if (stopped || !wanted) return;
      if (!/^wss?:\/\//.test(url)) {
        failures++;
        nextAt = now() + again[Math.min(failures, again.length) - 1]!;
        c.log("events: no line (" + (r.ok ? "no address" : r.error.subtype || r.error.type) + ")");
        return;
      }
      const ws = new WebSocket(url);
      let alive = now(), ready = false;
      const watch = setInterval(() => {
        // A line that died while the computer slept says nothing by itself.
        if (now() - alive > 2.5 * PING_MS) { ws.close(); lost(ws, "silent"); clearInterval(watch); return; }
        try { (ws as unknown as { ping?: () => void }).ping?.(); } catch { /* it is closing */ }
      }, PING_MS);
      for (const k of ["ping", "pong"]) ws.addEventListener(k as "message", () => { alive = now(); });
      ws.addEventListener("message", (m: MessageEvent) => {
        alive = now();
        let x: unknown;
        try { x = JSON.parse(String(m.data)); } catch { return; }
        if (!isObject(x)) return;
        if (typeof x.envelope_id === "string") ws.send(JSON.stringify({ envelope_id: x.envelope_id }));
        if (x.type === "hello" && !ready) {
          ready = true;
          failures = 0;
          const before = line;
          line = ws;
          // Taken over from a line that still stands: nothing was missed.
          if (before === undefined || since === undefined) { since = now(); c.log("events: listening"); c.ring(); }
          else if (before !== ws) { const t = setTimeout(() => { closers.delete(t); before.close(); }, 5_000); closers.add(t); } // what is still under way arrives
        } else if (x.type === "disconnect") {
          if (x.reason === "link_disabled") ws.close(); else void open(ws);
        } else if (x.type === "events_api" && isObject(x.payload)) event(x.payload);
      });
      const end = (why: string) => { clearInterval(watch); if (line === ws) lost(ws, why); else if (!ready && !stopped && line === undefined) { failures++; nextAt = now() + again[Math.min(failures, again.length) - 1]!; } };
      ws.addEventListener("close", (e) => end(String(e.code)));
      ws.addEventListener("error", () => end("error"));
      if (stopped) ws.close();
      closing.add(ws);
      ws.addEventListener("close", () => closing.delete(ws));
    } finally { opening = false; }
  };
  const closing = new Set<WebSocket>(), closers = new Set<ReturnType<typeof setTimeout>>();

  return {
    follow() { wanted = true; void open().catch(() => { opening = false; }); },
    rest(chat, read) {
      if ((heard.get(chat) ?? -Infinity) + LAG_MS > read) return false;
      return line !== undefined && since !== undefined && read >= since && now() - read < READ_MS ? true : undefined;
    },
    unbroken: (at) => line !== undefined && since !== undefined && since <= at,
    async stop() {
      stopped = true;
      for (const t of [...timers, ...closers]) clearTimeout(t);
      for (const ws of closing) ws.close();
    },
  };
}
