// Which session a message is for when it answers something the user typed themselves.
//
// One direct chat often holds several matters, each with a session of its own. A quote of what a session sent finds that
// session. What the user typed belongs to none, and the session that happens to follow the chat was woken for all of it.
// So the project it names decides: the folder of a running session, or another name of that project. Strict on purpose:
// exactly one project has to fit, otherwise the session that follows the chat is woken as before.
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, sep } from "node:path";
import type { Maybe, Topic } from "../../wake.ts";
import { key, mentions } from "./duty.ts";

export interface Room { owner: string; cwd: string }
/** Folder names that people also say about anything else. */
const COMMON = new Set(["admin", "android", "apps", "backend", "build", "client", "cloud", "code", "config", "core", "data", "demo", "desktop", "dist", "docs", "documents", "downloads", "frontend", "game", "github", "home", "library", "local", "main", "master", "mobile", "null", "page", "pages", "playground", "project", "projects", "public", "react", "repo", "repos", "sandbox", "scratch", "script", "scripts", "server", "service", "shared", "site", "source", "temp", "template", "test", "testing", "tests", "tools", "user", "users", "utils", "website", "work", "workspace", "worktree", "worktrees"]);
/** The name a folder gives its project; undefined when it says too little. */
export function projectName(cwd: string, home = homedir()): string | undefined {
  const name = basename(cwd);
  const wide = /[^\x00-\u{24f}]/u.test(name);
  if (cwd === home || name.includes(".") || COMMON.has(name.toLowerCase()) || key(name).length < (wide ? 2 : 4) || !/\p{L}{2}/u.test(name)) return undefined;
  return name;
}

const plain = (text: string) => text.replace(/https?:\/\/\S+/gi, " ");
/** The project folders that a text names. A name inside a longer one that fits too does not count. */
function namedIn(text: string, names: ReadonlyMap<string, readonly string[]>): string[] {
  const hits = [...names].flatMap(([cwd, all]) => all.filter((n) => mentions(plain(text), n)).map((n) => ({ cwd, n: key(n) })));
  return [...new Set(hits.filter((h) => !hits.some((o) => o.cwd !== h.cwd && o.n !== h.n && o.n.includes(h.n))).map((h) => h.cwd))];
}

/** `typed`: when the user last typed in a session, by address. `also`: a project's name → its other names. */
export function pickTopic(texts: readonly string[], follower: string, rooms: readonly Room[], typed: (owner: string) => number, also: Readonly<Record<string, readonly string[]>> = {}, home = homedir()): Topic {
  const names = new Map<string, string[]>();
  for (const { cwd } of rooms) {
    const name = projectName(cwd, home);
    if (name === undefined || names.has(cwd)) continue;
    const group = Object.entries(also).map(([k, l]) => [k, ...l]).find((g) => g.some((n) => key(n) === key(name))) ?? [];
    names.set(cwd, [name, ...group.filter((n) => key(n).length >= 4 || /[^\x00-\u{24f}]/u.test(n))]);
  }
  const at = rooms.find((r) => r.owner.toLowerCase() === follower.toLowerCase())?.cwd;
  const best = (cwd: string) => rooms.filter((r) => r.cwd === cwd).reduce((a, b) => (typed(b.owner) > typed(a.owner) ? b : a)).owner;
  // What the message itself names counts before what it answers.
  for (const text of texts) {
    const hits = namedIn(text, names);
    if (hits.length === 0) continue;
    // Working in that folder, or in one above it: it may well be its own matter.
    if (at !== undefined && hits.some((cwd) => cwd === at || cwd.startsWith(at + sep))) return { stays: true, others: [] };
    const found = hits.map((cwd) => ({ owner: best(cwd), project: basename(cwd) }));
    return found.length === 1 ? { ...found[0]!, others: [] } : { others: found.slice(0, 3) };
  }
  return { others: [] };
}

/** Reading the chat this long before the user typed there still belongs to it. */
const READ_MS = 2 * 3_600_000, LATELY_MS = 86_400_000;
/** For a message that names no project: the one session that read the chat around the time the user typed there, and whom to
 * ask otherwise. Not when the session that follows the chat has read it since, too: then either may be meant. */
export function withReaders(t: Topic, at: number, follower: string, rooms: readonly Room[], readers: Readonly<Record<string, number>>, typed: (owner: string) => number, now: number): Topic {
  if (t.owner !== undefined || t.stays === true || t.others.length > 0) return t;
  const me = follower.toLowerCase(), read = (o: string) => readers[o.toLowerCase()] ?? 0, as = (r: Room): Maybe => ({ owner: r.owner, project: basename(r.cwd) });
  const others = rooms.filter((r) => r.owner.toLowerCase() !== me), near = others.filter((r) => read(r.owner) >= at - READ_MS).sort((a, b) => read(b.owner) - read(a.owner));
  if (near.length === 1 && read(follower) < at) return { ...t, reader: as(near[0]!) };
  const lately = others.filter((r) => !near.includes(r) && now - typed(r.owner) < LATELY_MS).sort((a, b) => typed(b.owner) - typed(a.owner));
  return { ...t, likely: [...near, ...lately].slice(0, 3).map(as) };
}

/** Says of each session that a message could be for what it works on; without it when that cannot be told. */
export function withDoing(t: Topic, doing: (owner: string) => string | undefined): Topic {
  const say = (x: Maybe): Maybe => { let d: string | undefined; try { d = doing(x.owner); } catch { /* by its project then */ } return d ? { ...x, doing: d } : x; };
  return { ...t, others: t.others.map(say), ...(t.likely ? { likely: t.likely.map(say) } : {}) };
}

const TAIL = 2_000_000;
/** When the user last typed in each Claude Code session, by address. Only times and session ids are taken from the history. */
export function lastTyped(env: NodeJS.ProcessEnv): Map<string, number> {
  const out = new Map<string, number>();
  try {
    const fd = openSync(join(env.CLAUDE_CONFIG_DIR || join(env.HOME || homedir(), ".claude"), "history.jsonl"), "r");
    try {
      const size = fstatSync(fd).size, from = Math.max(0, size - TAIL), buffer = Buffer.alloc(size - from);
      readSync(fd, buffer, 0, buffer.length, from);
      for (const line of buffer.toString("utf8").split("\n")) try {
        const x = JSON.parse(line) as { timestamp?: unknown; sessionId?: unknown };
        if (typeof x.timestamp === "number" && typeof x.sessionId === "string") { const k = "claude-" + x.sessionId.slice(0, 8).toLowerCase(); out.set(k, Math.max(out.get(k) ?? 0, x.timestamp)); }
      } catch { /* cut, or not finished */ }
    } finally { closeSync(fd); }
  } catch { /* no history: any session of the project will do */ }
  return out;
}
