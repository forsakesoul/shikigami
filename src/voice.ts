// Which Skill of the user's says how their replies sound. Only the real path of its SKILL.md is kept: it is read anew
// every time, so that a long-running service never writes with what it read at its start.
// Nothing is kept of what a session has heard: it asks `shikigami voice show` before every draft.
import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

type Env = Record<string, string | undefined>;

export const VOICE_FILE_MAX = 256 * 1024;
/** What a draft that cannot read files gets of it. */
export const VOICE_DRAFT_MAX = 4000;

/** off: none chosen. Every other state than ok leaves the default voice in place. */
export type VoiceState = "off" | "ok" | "missing" | "file" | "big" | "empty" | "binary" | "unreadable";
export interface Voice {
  state: VoiceState;
  /** The chosen SKILL.md, also when it cannot be used now. */
  path: string;
  name: string;
  /** Without its front matter. */
  body: string;
  /** Too long for a draft to get all of it. */
  cut: boolean;
  /** Changes with the path, the text and whether it can be used. */
  mark: string;
  /** The user chose a voice at some time: sessions are told to ask from then on, also once it is off again, because one
   * that is open goes on as before until something makes it ask. */
  asks?: boolean;
}

const homeOf = (env: Env) => env.HOME || homedir();
const rootOf = (env: Env) => env.SHIKIGAMI_HOME || join(homeOf(env), ".shikigami");
const fileOf = (env: Env) => join(rootOf(env), "voice.json");
const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
export const OFF = "voice:off";

/** Reads one SKILL.md. The path has to be its real one. */
export function readSkill(path: string): Voice {
  const bad = (state: VoiceState): Voice => ({ state, path, name: basename(dirname(path)), body: "", cut: false, mark: OFF });
  let raw: string;
  try {
    const at = lstatSync(path);
    if (!at.isFile() || basename(path) !== "SKILL.md") return bad("file");
    if (at.size > VOICE_FILE_MAX) return bad("big");
    const bytes = readFileSync(path);
    // A text in another encoding would reach a draft as replacement marks.
    if (!isUtf8(bytes)) return bad("binary");
    raw = bytes.toString("utf8");
  } catch (error) {
    return bad((error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unreadable");
  }
  if (raw.includes("\0")) return bad("binary");
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  // By lines: the front matter may be empty, and a line of dashes in the text is no end of it.
  const lines = text.split("\n"), dashes = (line: string) => line.trimEnd() === "---";
  const end = dashes(lines[0]!) ? lines.findIndex((line, i) => i > 0 && dashes(line)) : -1;
  const front = end < 0 ? "" : lines.slice(1, end).join("\n"), body = lines.slice(end + 1).join("\n").trim();
  if (body === "") return bad("empty");
  const named = /^name:[ \t]*(.*)$/m.exec(front)?.[1]?.trim().replace(/^(["'])(.*)\1$/, "$2");
  return { state: "ok", path, name: (named || basename(dirname(path))).replace(/[\s\p{C}]+/gu, " ").slice(0, 80), body, cut: body.length > VOICE_DRAFT_MAX, mark: "voice:" + sha(path + "\0" + body) };
}

/** Nothing where the default holds, so that what was kept without a voice stays as it was. */
export const markOf = (voice: Voice): string | undefined => (voice.mark === OFF ? undefined : voice.mark);

const none: Voice = { state: "off", path: "", name: "", body: "", cut: false, mark: OFF };

/** The path of the chosen SKILL.md, empty when none is. */
export function chosenPath(env: Env = process.env): string {
  try {
    const kept = (JSON.parse(readFileSync(fileOf(env), "utf8")) as { path?: unknown }).path;
    return typeof kept === "string" ? kept : "";
  } catch { return ""; }
}
/** Changes whenever the file at the path does, without reading it. */
export function fileStamp(path: string): string {
  try { const at = lstatSync(path); return [at.mode, at.size, at.mtimeMs, at.ctimeMs, at.ino].join(":"); } catch (error) { return (error as NodeJS.ErrnoException).code ?? "?"; }
}
/** The voice as it is now. */
export function voiceOf(env: Env = process.env): Voice {
  const path = chosenPath(env);
  return { ...(path === "" ? none : readSkill(path)), asks: existsSync(fileOf(env)) };
}

export function chooseVoice(env: Env, path: string): void {
  const file = fileOf(env), part = file + "." + process.pid + ".part";
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  try {
    writeFileSync(part, JSON.stringify({ path }) + "\n", { mode: 0o600 });
    renameSync(part, file);
  } finally { rmSync(part, { force: true }); }
}
/** Keeps that a choice was made: see Voice.asks. Who never made one stays without the file. */
export function dropVoice(env: Env): void { if (existsSync(fileOf(env))) chooseVoice(env, ""); }

/** Bun on macOS finds nothing under a name with a backslash in it (1.3.14), although it is there: then one folder after the other. */
function real(p: string, links = 40): string | null {
  try { return realpathSync(p); } catch { /* below */ }
  if (dirname(p) === p || links < 0) return null;
  const dir = real(dirname(p), links);
  if (dir === null) return null;
  const at = join(dir, basename(p));
  try { return lstatSync(at).isSymbolicLink() ? real(resolve(dir, readlinkSync(at)), links - 1) : at; } catch { return null; }
}

export interface Candidate { id: string; name: string; path: string; body: string }
const UNSEEN = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu;
/** As a JSON string in which nothing is unseen, so that it still says exactly which file is meant. */
export const quoted = (s: string): string => JSON.stringify(s).replace(UNSEEN, (c) => c.split("").map((u) => "\\u" + u.charCodeAt(0).toString(16).padStart(4, "0")).join(""));
/** For a terminal or a prompt: as it is where that cannot mislead, else quoted. */
export const shown = (s: string): string => (s.search(UNSEEN) >= 0 || /\\|^"/.test(s) ? quoted(s) : s);

/** The SKILL.md in a Skill's folder, which may be a link; the file itself may not. */
function skillIn(dir: string): Candidate | null {
  const at = real(dir);
  if (at === null) return null;
  const v = readSkill(join(at, "SKILL.md"));
  return v.state === "ok" ? { id: sha(v.path).slice(0, 12), name: v.name, path: v.path, body: v.body } : null;
}

function skillRoots(env: Env): string[] {
  const home = homeOf(env);
  return [env.CLAUDE_CONFIG_DIR || join(home, ".claude"), env.CODEX_HOME || join(home, ".codex"), env.PI_CODING_AGENT_DIR || join(home, ".pi", "agent"), join(home, ".agents")];
}
/** Changes when a Skill is added or removed, without reading any. */
export const skillsStamp = (env: Env = process.env): string => skillRoots(env).map((root) => { try { return statSync(join(root, "skills")).mtimeMs; } catch { return 0; } }).join();
/** The Skills that the agents of this computer have, each real file once. */
export function voiceCandidates(env: Env = process.env): Candidate[] {
  const roots = skillRoots(env);
  const found = new Map<string, Candidate>();
  for (const root of roots) {
    let entries: string[] = [];
    try { entries = readdirSync(join(root, "skills")).sort(); } catch { continue; }
    for (const entry of entries) {
      if (entry.startsWith(".")) continue;
      const c = skillIn(join(root, "skills", entry));
      if (c !== null && !found.has(c.path)) found.set(c.path, c);
    }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
}

export type Resolved = { path: string } | { problem: "unknown" } | { problem: "ambiguous"; paths: string[] } | { problem: Exclude<VoiceState, "ok" | "off">; paths: string[] };

/** What the user named: a Skill by its name, or the path of its folder or SKILL.md. */
export function resolveVoice(what: string, env: Env = process.env, cwd = process.cwd()): Resolved {
  if (!what.includes("/") && !what.includes("\\") && !["SKILL.md", ".", "..", "~"].includes(what)) {
    const named = voiceCandidates(env).filter((c) => c.name === what || basename(dirname(c.path)) === what);
    if (named.length === 0) return { problem: "unknown" };
    // The same text under two paths is the same voice.
    if (new Set(named.map((c) => c.body)).size > 1) return { problem: "ambiguous", paths: named.map((c) => c.path) };
    return { path: named[0]!.path };
  }
  const given = resolve(cwd, what === "~" || what.startsWith("~/") ? join(homeOf(env), what.slice(2)) : what);
  let folder = given;
  try { if (!statSync(given).isDirectory()) folder = dirname(given); } catch { return { problem: "missing", paths: [given] }; }
  if (folder !== given && basename(given) !== "SKILL.md") return { problem: "file", paths: [given] };
  const at = real(folder);
  if (at === null) return { problem: "missing", paths: [given] };
  const v = readSkill(join(at, "SKILL.md"));
  return v.state === "ok" ? { path: v.path } : { problem: v.state as Exclude<VoiceState, "ok" | "off">, paths: [v.path] };
}
