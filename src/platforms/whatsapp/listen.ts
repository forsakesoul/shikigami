// Keeps the linked device connected while something waits for WhatsApp, and rings when a chat has something new.
// wacli holds one connection per store, in `sync --follow`. It tells of a new message by a request to this computer, which is
// only used as a doorbell: what counts is read from the store (chat.ts), so a false ring does no harm.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { split } from "../../sessions/windows.ts";
import type { Watch } from "../../wake.ts";
import { ANY, type TalkEars } from "../../wake-cli.ts";
import { WHATSAPP_CHAT_RE } from "./chat.ts";
import { childEnv, isObject, linkedOnce, storeDir } from "./wacli.ts";

/** A chat is still read this often while the doorbell works. */
const READ_MS = 60_000;
const AGAIN_MS = [5_000, 30_000, 120_000, 600_000];
/** Another process of Shikigami has the connection: messages come in all the same, only the doorbell is not here. */
const TAKEN_MS = 30_000;
const STEADY_MS = 60_000;
const RING_MS = 300;

export const syncArgs = (store: string, url: string): string[] => ["--store", store, "--events", "sync", "--follow", "--max-reconnect", "0", "--stale-threshold", "2m",
  // Not shown as online, so that the phone goes on ringing.
  "--presence-mode", "quiet", "--webhook", url, "--webhook-allow-private"];

const note = (env: NodeJS.ProcessEnv) => join(storeDir(env), "..", "listener.json");
/** There while the user disconnects: the store has to be free for that. */
export const leaving = (env: NodeJS.ProcessEnv): string => join(storeDir(env), "..", "leaving");
/** Ends the connection, whoever holds it here. It is not opened again while `leaving` is there. */
export function endListener(env: NodeJS.ProcessEnv, deps = system): void {
  try { const n = JSON.parse(readFileSync(note(env), "utf8")) as { pid: number }; if (Number.isSafeInteger(n.pid) && n.pid > 1 && deps.alive(n.pid) && ours(deps.command(n.pid), env)) deps.end(n.pid); } catch { /* none */ }
}
const system = {
  alive: (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } },
  command(pid: number): string {
    if (process.platform !== "win32") return spawnSync("/bin/ps", ["-ww", "-p", String(pid), "-o", "command="], { encoding: "utf8" }).stdout ?? "";
    if (!Number.isSafeInteger(pid) || pid <= 1) return "";
    const query = `[Console]::OutputEncoding=[Text.Encoding]::UTF8;(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`;
    return spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query], { encoding: "utf8", windowsHide: true, timeout: 10_000 }).stdout?.trim() ?? "";
  },
  end: (pid: number) => { process.kill(pid, "SIGTERM"); },
};
/** With this very store and no other. */
function ours(line: string, env: NodeJS.ProcessEnv): boolean {
  if (process.platform !== "win32") return line.includes("--store " + storeDir(env) + " ") && line.includes(" sync --follow");
  const [exe, flag, store, events, sync, follow] = split(line);
  return /(?:^|[\\/])wacli\.exe$/i.test(exe ?? "") && flag === "--store" && store === storeDir(env) &&
    events === "--events" && sync === "sync" && follow === "--follow";
}

/** One that was left behind by a Shikigami that is gone keeps the store for itself. Only that one is ended, never another wacli. */
export function endOrphan(env: NodeJS.ProcessEnv, deps = system): boolean {
  try {
    const n = JSON.parse(readFileSync(note(env), "utf8")) as { pid?: unknown; parent?: unknown };
    if (!Number.isSafeInteger(n.pid) || !Number.isSafeInteger(n.parent) || (n.pid as number) <= 1 || deps.alive(n.parent as number) || !deps.alive(n.pid as number)) return false;
    if (!ours(deps.command(n.pid as number), env)) return false;
    deps.end(n.pid as number);
    return true;
  } catch { return false; }
}

export function listenWhatsapp(c: { bin: string; env: NodeJS.ProcessEnv; log: (line: string) => void; ring: () => void; now?: () => number; start?: typeof spawn }): TalkEars & { /** Where the doorbell is. */ url: string } {
  const now = c.now ?? Date.now, start = c.start ?? spawn, heard = new Map<string, number>(), key = randomUUID();
  let child: ChildProcess | undefined, ready: number | undefined, nextAt = 0, failures = 0, stopped = false, wanted = false, said = "", timer: ReturnType<typeof setTimeout> | undefined;

  const bell = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
    if (req.method !== "POST" || new URL(req.url).pathname !== "/" + key) return new Response(null, { status: 404 });
    const body: unknown = await req.json().catch(() => null), chat = isObject(body) ? body.Chat : undefined;
    if (typeof chat === "string") { heard.set(ANY, now()); if (WHATSAPP_CHAT_RE.test(chat)) heard.set(chat, now()); timer ??= setTimeout(() => { timer = undefined; c.ring(); }, RING_MS); }
    return new Response(null, { status: 204 });
  } });
  const url = "http://127.0.0.1:" + bell.port + "/" + key;

  const event = (line: string) => {
    let e: unknown;
    try { e = JSON.parse(line); } catch { return; }
    const x = isObject(e) ? e : {}, data = isObject(x.data) ? x.data : {};
    if (x.event === "connected") { ready ??= now(); if (said !== "on") c.log("whatsapp: connected"); said = "on"; }
    if (x.event === "logged_out") { ready = undefined; c.log("whatsapp: this device was removed on the phone"); }
    if (x.event === "error" && typeof data.message === "string") why = data.message;
  };
  let why = "";
  const open = () => {
    const store = storeDir(c.env);
    mkdirSync(store, { recursive: true, mode: 0o700 });
    why = "";
    const me = start(c.bin, syncArgs(store, url), { windowsHide: true, env: childEnv(c.bin, c.env), stdio: ["ignore", "ignore", "pipe"] });
    child = me;
    const from = now();
    let rest = "", ended = false;
    if (me.pid) try { writeFileSync(note(c.env), JSON.stringify({ pid: me.pid, parent: process.pid }), { mode: 0o600 }); } catch { /* only a help for later */ }
    me.stderr!.on("data", (d: Buffer) => { rest += d.toString("utf8"); const lines = rest.split("\n"); rest = lines.pop()!.slice(-100_000); if (child === me) lines.forEach(event); });
    const end = (code: number | null) => {
      if (ended) return;
      ended = true;
      if (child !== me) return;
      if (rest) event(rest);
      const taken = /store is locked/i.test(why);
      child = ready = undefined;
      if (taken && endOrphan(c.env)) c.log("whatsapp: ended a listener that was left behind");
      failures = now() - from >= STEADY_MS ? 0 : failures + 1;
      const wait = taken ? TAKEN_MS : AGAIN_MS[Math.min(Math.max(failures, 1), AGAIN_MS.length) - 1]!, line = taken ? "taken" : why || "ended (" + code + ")";
      nextAt = now() + wait;
      // No text of a message is ever in an error, but a number may be.
      if (!stopped && line !== said) c.log("whatsapp: " + (taken ? "another process has the connection" : line.replace(/\d{5,}/g, "…").slice(0, 200)));
      said = line;
    };
    me.on("error", () => end(127));
    me.on("close", end);
  };

  return {
    url,
    follow(watches: readonly Watch[], every = false) {
      wanted = !stopped && (every || watches.some((w) => WHATSAPP_CHAT_RE.test(w.chat)));
      if (wanted && child === undefined && now() >= nextAt && linkedOnce(c.env) && !existsSync(leaving(c.env))) open();
    },
    rest(chat, read) {
      if ((heard.get(chat) ?? -Infinity) >= read) return false;
      return ready !== undefined && read >= ready && now() - read < READ_MS ? true : undefined;
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      const c0 = child;
      child = ready = undefined;
      if (c0 && c0.exitCode === null) await new Promise<void>((resolve) => { const t = setTimeout(resolve, 5_000); c0.on("close", () => { clearTimeout(t); resolve(); }); c0.kill("SIGTERM"); });
      await bell.stop(true);
    },
  };
}
