// Brings the tools up to what this Shikigami needs (tool-needs.ts): right after Shikigami itself was updated, and when a feature
// finds one too old. Beside that they are updated once a day. Whoever turned updates off is told what is missing instead.
import { working } from "./auto-update.ts";
import { extraDeps } from "./recommended.ts";
import { BUSY, toolDeps, whyNot, renewed, type ToolDeps } from "./tools.ts";
import { whileUpgrading } from "./tool-hold.ts";
import { below, lacks, least as leastFor, RAISED, toolFor, type Feature, type Raised, type Short } from "./tool-needs.ts";
import { claimTools, failedMark, knownVersion, noteTools, shortTools, toolAt, toolEnv, toolsLooked, toolState, type Mark } from "./tool-state.ts";
import { autoUpdates, cacheDir, steadyUpdates, type Env } from "./update-state.ts";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HOUR = 3_600_000, MINUTE = 60_000;
type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const json = (s: string): Obj | null => { try { const v: unknown = JSON.parse(s.slice(Math.max(0, s.indexOf("{")))); return isObject(v) ? v : null; } catch { return null; } };
const rows = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObject) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export interface KeepDeps extends Pick<ToolDeps, "use" | "bring" | "now" | "wait"> {
  /** The version of a tool on this computer; null: not installed. "": it does not say. */
  have: (tool: Raised) => Promise<string | null>;
  /** stop-slop does not belong to the family that use looks after. */
  slop: () => Promise<string | undefined>;
  /** On-call reads or sends just now, perhaps with one of them. */
  busy: () => boolean;
  /** How long to wait for a quiet moment. */
  quiet: number;
}
async function versionNow(tool: Raised, env: Env): Promise<string | null> {
  const at = toolAt(tool, env);
  if (at === null) return null;
  // What is in the usual place may be a small script that stays as it was while the program behind it is updated.
  const known = knownVersion(tool, env), asked = toolState(env).have[tool]?.at ?? 0;
  if (known !== undefined && Math.abs(Date.now() - asked) < HOUR) return known;
  let out = "";
  try {
    const p = Bun.spawn([at.bin, "--version"], { env: { ...toolEnv(env), MEMORY_USE_NO_UPDATE_CHECK: "1", USE_NO_UPDATE_CHECK: "1" }, stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 15_000 });
    out = await new Response(p.stdout).text();
    await p.exited;
  } catch { return ""; }
  const v = /\d+\.\d+\.\d+/.exec(out)?.[0] ?? "";
  if (v) noteTools(env, (s) => { s.have[tool] = { version: v, stamp: at.stamp, at: Date.now() }; });
  return v;
}
export const keepDeps = (env: Env = process.env): KeepDeps => {
  const t = toolDeps(env);
  return { use: t.use, bring: t.bring, now: t.now, wait: t.wait, have: (tool) => versionNow(tool, env), slop: () => extraDeps(env as NodeJS.ProcessEnv).install["stop-slop"](() => {}), busy: () => working(env), quiet: 5 * MINUTE };
};

const mark = (env: Env, tool: Raised, m: Mark | undefined) => noteTools(env, (s) => { if (m) s.marks[tool] = m; else delete s.marks[tool]; });
/** A tool got a new version: the sessions that are open have read what came with the old one. */
export const noteRenewed = (env: Env, tool: string, version: string, now: number): void => noteTools(env, (s) => { s.renewed[tool] = { version, at: now }; });
/** After an update its version is asked anew, whatever its file looks like. */
const forget = (env: Env, tool: string): void => { if (toolState(env).have[tool as Raised]) noteTools(env, (s) => { delete s.have[tool as Raised]; }); };
/** The same, from what use says of an upgrade. */
export function noteUpgraded(env: Env, out: Obj | null, now: number): void {
  const skills = rows(out?.items).filter((x) => x.channel === "skill" && str(x.name) !== "");
  const kept = new Set(skills.filter((x) => x.status === "manual" && /differs from known owner baseline/.test(str(x.reason))).map((x) => str(x.name)));
  if (skills.length > 0) { const had = toolState(env).copies; if (skills.some((x) => kept.has(str(x.name)) !== (had[str(x.name)] !== undefined))) noteTools(env, (s) => { for (const x of skills) { const n = str(x.name); if (kept.has(n)) s.copies[n] ??= now; else delete s.copies[n]; } }); }
  for (const x of rows(out?.items)) if (x.channel === "cli" && x.status === "updated" && str(x.after) !== "" && x.after !== x.before) { forget(env, str(x.name)); noteRenewed(env, str(x.name), str(x.after), now); }
}

/** Brings one tool up to a version. By itself only as often as is sensible; `asked`: the user pressed for it. */
async function raise(tool: Raised, have: string, want: string, env: Env, d: KeepDeps, { asked = false, quiet = d.quiet } = {}): Promise<boolean> {
  const was = toolState(env).marks[tool], now = d.now();
  if (!asked && was && was.least === want && was.why !== "off" && was.next > now && was.next < now + 48 * HOUR) return false;
  const fail = (said: string): false => { mark(env, tool, failedMark(was, want, said.slice(0, 200), d.now())); return false; };
  for (const until = now + quiet; d.busy(); await d.wait(2_000)) if (d.now() >= until) { mark(env, tool, { least: want, why: "busy", next: d.now() + 10 * MINUTE }); return false; }
  let said = "";
  if (tool === "stop-slop") said = (await d.slop().catch(() => "failed")) ?? "";
  else {
    const say = async (ms: number, ...args: string[]) => { const r = await d.use(ms)?.(args).catch(() => undefined); return { code: r?.code ?? null, out: r ? json(r.stdout) : null }; };
    if (d.use(1) === null && !(await d.bring())) return fail("use");
    // What is published is asked first: for one that is not out yet nothing is installed, and nothing is tried again and again.
    const look = await say(120_000, "upgrade", tool, "--check", "--json"), target = str(rows(look.out?.items).find((x) => x.name === tool && x.channel === "cli")?.target);
    if (target !== "" && below(target, want)) { mark(env, tool, { least: want, why: "unreleased", next: d.now() + 6 * HOUR }); return false; }
    for (const until = d.now() + 10 * MINUTE; ; await d.wait(5_000)) {
      // This brings the program, and what it tells Claude Code and Codex about itself.
      const r = await whileUpgrading([tool], 20 * MINUTE, () => say(20 * MINUTE, "upgrade", tool, "--json"), env);
      if (r.code === BUSY && d.now() < until) continue;
      if (r.code === BUSY) { mark(env, tool, { least: want, why: "busy", next: d.now() + 10 * MINUTE }); return false; }
      if (!renewed(r.out, tool)) said = whyNot(r.out, tool);
      break;
    }
  }
  forget(env, tool);
  const v = await d.have(tool);
  if (!v || below(v, want)) return fail(said);
  mark(env, tool, undefined);
  if (v !== have) noteRenewed(env, tool, v, d.now());
  return true;
}

/** Every tool that is here and too old for something. Those that are not here are left to who installs them. */
async function raiseAll(env: Env, d: KeepDeps, may: boolean): Promise<void> {
  for (const tool of RAISED) {
    const v = await d.have(tool), gone = v ? lacks(tool, v) : undefined;
    if (!gone) { if (toolState(env).marks[tool]) mark(env, tool, undefined); continue; }
    if (may) await raise(tool, v!, gone.least, env, d); else if (toolState(env).marks[tool]?.why !== "unreleased") mark(env, tool, { least: gone.least, why: "off", next: 0 });
  }
  toolsLooked(env);
}

/** For a feature that is about to be used. Undefined: its tool can do it, perhaps only since now. A tool that is missing is not
 * said to be old. `wait`: how long the feature can stand still for a quiet moment. */
export async function ready(f: Feature, env: Env = process.env, { asked = false, wait = 20_000, d = keepDeps(env) }: { asked?: boolean; wait?: number; d?: KeepDeps } = {}): Promise<Short | undefined> {
  const primary = await readyTool(f, env, asked, wait, d);
  // An absent optional manager is never installed. Other managers need only chrome-use.
  if (primary || f !== "site-signin" || env.AGENT_BROWSER_AUTO_LOGIN?.toLowerCase() === "1password") return primary;
  return readyTool("site-vault", env, asked, wait, d);
}
async function readyTool(f: Feature, env: Env, asked: boolean, wait: number, d: KeepDeps): Promise<Short | undefined> {
  const tool = toolFor(f) as Raised, v = await d.have(tool), want = leastFor(f);
  if (!v || !below(v, want)) return undefined;
  if ((asked || (await allowed(env, d))) && (await raise(tool, v, want, env, d, { asked, quiet: wait }))) return undefined;
  const now = await d.have(tool), gone = now ? lacks(tool, now) : undefined;
  if (!gone) return undefined;
  const m = toolState(env).marks[tool];
  return { tool, have: now!, ...gone, why: m?.why ?? "off", ...(m?.said ? { said: m.said } : {}) };
}
/** The user pressed for it. */
export async function raiseTool(tool: string, env: Env = process.env, d: KeepDeps = keepDeps(env)): Promise<void> {
  const t = RAISED.find((x) => x === tool), v = t && (await d.have(t)), gone = t && v ? lacks(t, v) : undefined;
  if (gone) await raise(t!, v!, gone.least, env, d, { asked: true });
}
/** After an update that the user pressed for. */
export async function checkTool(tool: string, env: Env, out: Record<string, unknown> | null = null, d: KeepDeps = keepDeps(env)): Promise<void> {
  noteUpgraded(env, out, d.now());
  if (!(RAISED as readonly string[]).includes(tool)) return;
  forget(env, tool);
  const v = await d.have(tool as Raised), gone = v ? lacks(tool as Raised, v) : undefined, was = toolState(env).marks[tool as Raised];
  if (!gone) { if (was) mark(env, tool as Raised, undefined); return; }
  const r = await d.use(120_000)?.(["upgrade", tool, "--check", "--json"]).catch(() => undefined), target = str(rows(json(r?.stdout ?? "")?.items).find((x) => x.name === tool && x.channel === "cli")?.target);
  mark(env, tool as Raised, target !== "" && below(target, gone.least) ? { least: gone.least, why: "unreleased", next: d.now() + 6 * HOUR } : failedMark(was, gone.least, whyNot(out, tool), d.now()));
}
/** What the last look found, looked at anew where a file changed. */
export async function lookAtTools(env: Env = process.env, d: KeepDeps = keepDeps(env)): Promise<Short[]> { for (const t of RAISED) await d.have(t); return shortTools(env); }

// ---- once a day ------------------------------------------------------------------------------------------------

type Note = { at?: number; off?: boolean };
const notePath = (env: Env) => join(cacheDir(env), "tools.json");
const readNote = (env: Env): Note => { try { const v: unknown = JSON.parse(readFileSync(notePath(env), "utf8")); return isObject(v) ? v : {}; } catch { return {}; } };
function note(env: Env, change: Note) {
  mkdirSync(cacheDir(env), { recursive: true });
  const next = notePath(env) + "." + process.pid + ".tmp";
  writeFileSync(next, JSON.stringify({ ...readNote(env), ...change }) + "\n");
  renameSync(next, notePath(env));
}
const quietHere = (env: Env) => !!(env.CI || env.USE_NO_AUTOUPDATE || env.USE_NO_UPDATE_CHECK);
async function choice(env: Env, d: Pick<KeepDeps, "use">): Promise<Obj | null> {
  const r = await d.use(60_000)?.(["auto", "status", "--json"]).catch(() => undefined), out = r?.code === 0 ? json(r.stdout) : null;
  return out !== null && isObject(out.config) ? out : null;
}
/** May a tool be updated without asking: not when updates are off, nor when the user turned only those of the tools off by hand. */
async function allowed(env: Env, d: Pick<KeepDeps, "use">, now?: Obj | null): Promise<boolean> {
  if (quietHere(env) || !autoUpdates(env)) return false;
  const c = now === undefined ? await choice(env, d) : now;
  return c === null || (c.config as Obj).enabled === true || c.members !== false || readNote(env).off === true;
}

/** One switch for Shikigami and the tools: on, they are upgraded once a day; off, they do not update themselves either. Whoever
 * set up use's own schedule keeps it as it is. Who wants only versions that have proved themselves gets none before one is needed.
 * `due`: only what Shikigami needs. Called by the process that looks for a new Shikigami. */
export async function keepTools(env: Env = process.env, d: KeepDeps = keepDeps(env), due = false): Promise<"none" | "theirs" | "off" | "rests" | "busy" | "done"> {
  if (quietHere(env)) return "none";
  claimTools(env, d.now());
  const now = await choice(env, d);
  await raiseAll(env, d, await allowed(env, d, now));
  if (due || now === null) return due ? "rests" : "none";
  const say = async (...args: string[]) => { const r = await d.use(20 * MINUTE)!(args); return { code: r.code, out: json(r.stdout) }; };
  if ((now.config as Obj).enabled === true) return "theirs";
  const was = readNote(env);
  if (!autoUpdates(env)) {
    // Off is only noted as ours when it was on: a user who turned the tools off by hand finds them off later too.
    if (now.members === true && (await say("auto", "disable", "--members", "--json")).code === 0) note(env, { off: true });
    return "off";
  }
  if (was.off) { if ((await say("auto", "enable", "--members", "--json")).code === 0) note(env, { off: false }); }
  else if (now.members === false) return "off";
  if (steadyUpdates(env)) return "rests";
  if (d.now() - (was.at ?? 0) < 24 * HOUR && (was.at ?? 0) <= d.now()) return "rests";
  if (d.busy()) return "busy"; // on-call may be reading or sending with one of them
  const have = rows((await say("status", "--json")).out?.clis).map((c) => str(c.name)).filter((n) => n && !["shikigami", "lark-use", "lark-cli-ext"].includes(n));
  if (have.length > 0) {
    const r = await whileUpgrading(have, 20 * 60_000, () => say("upgrade", ...have, "--json"), env);
    if (r.code === BUSY) return "busy"; // with the next look, in an hour
    noteUpgraded(env, r.out, d.now());
  }
  note(env, { at: d.now() });
  return "done";
}
