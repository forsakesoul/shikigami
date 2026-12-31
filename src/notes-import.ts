// Bringing in what other AIs were told: the memory of Claude Code and of Codex, their files of rules, a folder of Markdown, and
// what ChatGPT or Claude on the web remember. First only what there is and how much; it is read once the user ticked it, and
// shown by project before anything is saved. The originals are only read. No AI takes part: rules on this computer do it all.
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative } from "node:path";

type Env = NodeJS.ProcessEnv;
export type Kind = "claude" | "claude-md" | "codex" | "agents" | "folder" | "web" | "paste";
/** What there is to read. `at` is the folder or the file, `text` what was pasted. */
export interface Source { id: string; kind: Kind; count: number; on: boolean; at?: string; text?: string }
/** Why something is not ticked: it is about one project, it will be over soon, it is a rule that is read anyway, or it tells of one session. */
type Why = "project" | "temp" | "rule" | "session";
export interface Entry { id: string; group: string; title: string; body: string; from: string; date?: string; on: boolean; why?: Why }
interface Group { id: string; kind: Kind; name: string }
export interface Conflict { entry: Entry; path: string; title: string; old: string; pick: "old" | "new" | "both" }
export interface Existing { path: string; title: string; key: string | null; body: string }
export interface Found { groups: Group[]; entries: Entry[]; conflicts: Conflict[]; merged: number; already: number; long: number; secrets: Record<string, number>; personal: Record<string, number> }

const MOST = 5000, LONG = 60_000, BIG = 4_000_000;
const names = (dir: string): string[] => { try { return readdirSync(dir).sort(); } catch { return []; } };
const isFile = (p: string): boolean => { try { return statSync(p).isFile(); } catch { return false; } };
const day = (p: string): string | undefined => { try { const t = statSync(p).mtime; return [t.getFullYear(), t.getMonth() + 1, t.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); } catch { return undefined; } };
const hash = (s: string): string => createHash("sha256").update(s).digest("hex").slice(0, 12);
const plain = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const short = (s: string, n = 90): string => { const one = s.replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").trim(); return [...one].length > n ? [...one].slice(0, n - 1).join("") + "…" : one; };

const claudeHome = (env: Env, home: string) => env.CLAUDE_CONFIG_DIR || join(home, ".claude");
const codexHome = (env: Env, home: string) => env.CODEX_HOME || join(home, ".codex");
const mds = (dir: string): string[] => names(dir).filter((f) => f.endsWith(".md")).map((f) => join(dir, f)).filter(isFile);
const memoryOf = (dir: string): string[] => mds(join(dir, "memory")).filter((p) => basename(p) !== "MEMORY.md");
function walk(dir: string): string[] {
  const out: string[] = [];
  const go = (at: string, deep: number) => {
    for (const f of names(at)) {
      if (out.length >= MOST || f.startsWith(".") || f === "node_modules") continue;
      const p = join(at, f);
      let s; try { s = lstatSync(p); } catch { continue; }
      if (s.isDirectory() && deep < 12) go(p, deep + 1);
      else if (s.isFile() && /\.(?:md|markdown)$/i.test(f)) out.push(p);
    }
  };
  go(dir, 0);
  return out;
}
/** The files of a source, with the group that each belongs to. */
function files(s: Source, env: Env, home: string): { path: string; group: string; name: string; why?: Why }[] {
  const claude = claudeHome(env, home), codex = codexHome(env, home);
  switch (s.kind) {
    case "claude": return names(join(claude, "projects")).flatMap((p) => { const name = projectName(p, home); return memoryOf(join(claude, "projects", p)).map((path) => ({ path, group: p, name })); });
    case "claude-md": return [join(claude, "CLAUDE.md"), ...mds(join(claude, "rules"))].filter(isFile).map((path) => ({ path, group: "", name: "", why: "rule" as const }));
    case "agents": return [join(codex, "AGENTS.md")].filter(isFile).map((path) => ({ path, group: "", name: "", why: "rule" as const }));
    // Codex keeps a summary and its raw material beside MEMORY.md, with the same in them.
    case "codex": return ["memories", "memories_v2"].flatMap((m) => [
      ...[join(codex, m, "MEMORY.md")].filter(isFile).concat(mds(join(codex, m, "extensions", "ad_hoc", "notes"))).map((path) => ({ path, group: "", name: "" })),
      ...mds(join(codex, m, "rollout_summaries")).map((path) => ({ path, group: "sessions", name: "", why: "session" as const }))]);
    case "folder": return walk(s.at!).map((path) => { const g = relative(s.at!, dirname(path)).split(/[\\/]/)[0]!; return { path, group: g, name: g }; });
    default: return [];
  }
}
/** What this computer has, by the names of the files only: nothing is opened. */
export function sources(env: Env = process.env, home: string = homedir()): Source[] {
  return (["claude", "codex", "claude-md", "agents"] as const).map((kind) => ({ id: kind, kind, count: 0, on: false }))
    .map((s) => ({ ...s, count: files(s, env, home).length })).filter((s) => s.count > 0);
}
export function folder(at: string): Source | undefined {
  const s: Source = { id: "folder:" + hash(at), kind: "folder", at, count: 0, on: true };
  s.count = files(s, {}, "").length;
  return s.count > 0 ? s : undefined;
}

/** Claude Code writes /a/b.c as -a-b-c. Which folder that is, is seen by what there is. */
export function projectName(coded: string, home: string): string {
  const code = (s: string) => s.replace(/[^A-Za-z0-9]/g, "-");
  let at = "/", rest = coded.replace(/^-/, ""), name = "";
  if (coded.startsWith(code(home))) { at = home; rest = coded.slice(code(home).length + 1); if (!rest) return "~"; }
  while (rest) {
    const next = names(at).filter((f) => rest === code(f) || rest.startsWith(code(f) + "-")).sort((a, b) => b.length - a.length)[0];
    if (next === undefined) return name ? name + "/" + rest : rest;
    at = join(at, next); name = next; rest = rest.slice(code(next).length + 1);
  }
  return name;
}

/** A text in pieces that each say one thing: by its headings, else by its points, paragraphs or lines. */
export function pieces(text: string): { title: string; body: string }[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n"), heads: { at: number; level: number; title: string }[] = [];
  let code = false;
  lines.forEach((l, at) => { if (/^\s*(?:```|~~~)/.test(l)) code = !code; const h = code ? null : /^(#{1,6})\s+(.+?)\s*#*$/.exec(l); if (h) heads.push({ at, level: h[1]!.length, title: h[2]! }); });
  if (heads.length > 0) {
    // One title over everything is no division.
    const top = Math.min(...heads.map((h) => h.level)), one = heads.filter((h) => h.level === top).length === 1 && heads.length > 1;
    const level = one ? Math.min(...heads.filter((h) => h.level > top).map((h) => h.level)) : top;
    const cuts = heads.filter((h) => h.level <= level), out: { title: string; body: string }[] = [];
    const before = lines.slice(0, cuts[0]!.at).join("\n").trim();
    if (before) out.push({ title: short(before), body: before });
    cuts.forEach((h, i) => { const body = lines.slice(h.at + 1, cuts[i + 1]?.at).join("\n").trim(); if (body) out.push({ title: short(h.title), body }); });
    return out;
  }
  const point = /^\s{0,3}(?:[-*•]|\d+[.)、])\s+/, points = lines.filter((l) => point.test(l)).length, full = lines.filter((l) => l.trim());
  let parts: string[];
  if (points > 1) { parts = []; for (const l of full) { if (point.test(l) || parts.length === 0) parts.push(l.replace(point, "")); else parts[parts.length - 1] += "\n" + l; } }
  else parts = /\n\s*\n/.test(text.trim()) ? text.split(/\n\s*\n/) : full;
  return parts.map((p) => p.trim()).filter(Boolean).map((body) => ({ title: short(body), body }));
}

/** The head of a memory of Claude Code, and what comes after it. */
function headed(text: string): { name?: string; about?: string; type?: string; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { body: text.trim() };
  const at = (k: string) => { const v = new RegExp("^\\s*" + k + ":\\s*(.+?)\\s*$", "m").exec(m[1]!)?.[1]; return v?.replace(/^(["'])(.*)\1$/, "$2") || undefined; };
  return { name: at("name"), about: at("description"), type: at("type"), body: text.slice(m[0].length).trim() };
}

const SOON = /今天|明天|今晚|本周|这周|下周|暂时|临时|进行中|今日|明日|今週|来週|一時的|作業中|\b(?:today|tomorrow|tonight|this week|next week|temporar(?:y|ily)|in progress|wip|hoy|mañana|esta semana|provisional(?:mente)?|en curso)\b/iu;
const NAMED = /(?:身份证|护照|驾照|社保|银行卡|信用卡|家庭住址|家庭地址|住址|家住|マイナンバー|パスポート|免許証|自宅住所|住所|口座番号|\b(?:home address|passport|social security|driver'?s licen[cs]e|bank account|credit card|domicilio|pasaporte|DNI|cuenta bancaria)\b)[^\n：:]{0,14}[：:]\s*(?=[^\n]*\d)\S/iu;
/** Documents, cards and addresses belong to profile-use, which asks before it shows them. */
export function personal(text: string): boolean {
  if (NAMED.test(text)) return true;
  for (const [n] of text.matchAll(/(?<![\dA-Za-z])\d{17}[\dXx](?![\dA-Za-z])/g)) {
    const sum = [...n.slice(0, 17)].reduce((a, c, i) => a + Number(c) * [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2][i]!, 0);
    if ("10X98765432"[sum % 11] === n[17]!.toUpperCase()) return true;
  }
  for (const [n] of text.matchAll(/(?<![\w.-])[3-6]\d{3}(?:[ -]?\d{4}){2}[ -]?\d{2,7}(?![\w-])/g)) {
    const d = n.replace(/\D/g, "");
    if (d.length >= 15 && [...d].reverse().reduce((a, c, i) => { const x = Number(c) * (i % 2 ? 2 : 1); return a + (x > 9 ? x - 9 : x); }, 0) % 10 === 0) return true;
  }
  return false;
}
function alike(a: string, b: string): boolean {
  if (a === b) return true;
  const cut = (s: string) => { const out = new Set<string>(); for (let i = 0; i + 3 <= s.length; i++) out.add(s.slice(i, i + 3)); return out; };
  const x = cut(a), y = cut(b);
  let both = 0; for (const t of x) if (y.has(t)) both++;
  return both > 0 && both / (x.size + y.size - both) >= 0.9;
}

/** The files about memory in what ChatGPT or Claude let their users download; undefined when there is none. */
export async function webMemory(path: string): Promise<string | undefined> {
  const about = (n: string) => /memor/i.test(basename(n)) && /\.(?:json|md|txt)$/i.test(n);
  const texts: [string, string][] = [];
  if (/\.zip$/i.test(path)) {
    const out = async (...cmd: string[]) => { try { const p = Bun.spawn(cmd, { stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 120_000 }); const t = await new Response(p.stdout).text(); return (await p.exited) === 0 ? t : ""; } catch { return ""; } };
    const linux = process.platform === "linux", list = await (linux ? out("unzip", "-Z1", path) : out("tar", "-tf", path));
    // A name goes back to the program as a pattern, so only plain ones do.
    for (const n of list.split(/\r?\n/).filter((x) => about(x) && /^[\w./ -]+$/.test(x) && !x.startsWith("-")).slice(0, 20)) texts.push([n, await (linux ? out("unzip", "-p", path, n) : out("tar", "-xOf", path, n))]);
  } else if (about(path)) { try { if (statSync(path).size <= BIG) texts.push([path, readFileSync(path, "utf8")]); } catch { /* gone */ } }
  const said = texts.flatMap(([n, t]) => {
    if (!/\.json$/i.test(n)) return [t];
    const out: string[] = [];
    const go = (v: unknown, k = ""): void => { if (typeof v === "string") { if (!/id$|_at$|date|time|email|name$/i.test(k) && v.trim().length > 3) out.push(v); } else if (Array.isArray(v)) v.forEach((x) => go(x, k)); else if (v && typeof v === "object") for (const [a, b] of Object.entries(v)) go(b, a); };
    try { go(JSON.parse(t)); } catch { /* not JSON after all */ }
    return out;
  }).map((t) => t.trim()).filter(Boolean);
  return said.length > 0 ? said.join("\n\n") : undefined;
}

/** Reads what the user ticked, and sorts it. `there` are the notes that they have already. */
export async function read(list: Source[], there: Existing[], env: Env = process.env, home: string = homedir()): Promise<Found> {
  const out: Found = { groups: [], entries: [], conflicts: [], merged: 0, already: 0, long: 0, secrets: {}, personal: {} };
  const all: Entry[] = [];
  const add = (s: Source, g: { group: string; name: string }, what: string, title: string, body: string, from: string, date: string | undefined, why?: Why) => {
    if (all.length >= MOST || body.length > LONG) { out.long++; return; }
    if (personal(title + "\n" + body)) { out.personal[from] = (out.personal[from] ?? 0) + 1; return; }
    const id = s.id + "/" + g.group;
    if (!out.groups.some((x) => x.id === id)) out.groups.push({ id, kind: s.kind, name: g.name });
    const soon = why ?? (SOON.test(title + "\n" + body.slice(0, 200)) ? "temp" : undefined);
    all.push({ id: s.kind + "-" + hash(what), group: id, title: short(title, 150), body, from, ...(date ? { date } : {}), on: soon === undefined, ...(soon ? { why: soon } : {}) });
  };
  let n = 0;
  for (const s of list.filter((x) => x.on)) {
    if (s.text !== undefined) { for (const p of pieces(s.text)) add(s, { group: "", name: "" }, plain(p.body), p.title, p.body, s.at ? basename(s.at) : "", undefined); continue; }
    for (const f of files(s, env, home)) {
      if (++n % 50 === 0) await Bun.sleep(0); // the service goes on answering meanwhile
      let text: string;
      try { if (statSync(f.path).size > BIG) { out.long++; continue; } text = readFileSync(f.path, "utf8"); } catch { continue; }
      const own = relative(s.kind === "folder" ? s.at! : home, f.path), from = (s.kind === "folder" ? basename(s.at!) + "/" : own.startsWith("..") ? "" : "~/") + (own.startsWith("..") ? basename(f.path) : own).replaceAll("\\", "/");
      const h = headed(text);
      if (!h.body) continue;
      if (s.kind === "claude-md" || s.kind === "agents" || (s.kind === "codex" && basename(f.path) === "MEMORY.md")) { for (const p of pieces(h.body)) add(s, f, own + "\n" + plain(p.title), p.title, p.body, from, day(f.path), f.why); continue; }
      const title = h.about ?? /^#\s+(.+)$/m.exec(h.body)?.[1] ?? h.name ?? basename(f.path, extname(f.path));
      add(s, f, own, title, h.body.replace(/^#\s+.+\n+/, "") || h.body, from, day(f.path), f.why ?? (s.kind === "claude" && h.type === "project" ? "project" : undefined));
    }
  }
  // The same from two places is one. What is newer stays.
  const bodies = new Map<string, Entry>(), titles = new Map<string, Entry[]>(), kept: Entry[] = [], ids = new Set<string>();
  for (const e of [...all].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))) {
    const body = plain(e.body), title = plain(e.title), twin = bodies.get(body) ?? titles.get(title)?.find((x) => alike(plain(x.body), body));
    if (twin || ids.has(e.id)) { out.merged++; if (twin && e.on && twin.why !== "temp") { twin.on = true; delete twin.why; } continue; }
    bodies.set(body, e); titles.set(title, [...(titles.get(title) ?? []), e]); ids.add(e.id); kept.push(e);
  }
  const have = new Set(there.map((x) => plain(x.body))), keys = new Set(there.flatMap((x) => (x.key?.startsWith("import/") ? [x.key.split("/").pop()!] : []))), called = new Map(there.map((x) => [plain(x.title), x]));
  for (const e of kept) {
    if (keys.has(e.id) || have.has(plain(e.body))) { out.already++; continue; }
    const old = called.get(plain(e.title));
    if (old && plain(e.title)) { out.conflicts.push({ entry: e, path: old.path, title: old.title, old: old.body, pick: "old" }); continue; }
    out.entries.push(e);
  }
  const order = new Map(out.groups.map((g) => [g.id, 0]));
  for (const e of out.entries) order.set(e.group, order.get(e.group)! + 1);
  out.groups = out.groups.filter((g) => order.get(g.id)! > 0).sort((a, b) => list.findIndex((s) => a.id.startsWith(s.id + "/")) - list.findIndex((s) => b.id.startsWith(s.id + "/")) || order.get(b.id)! - order.get(a.id)!);
  return out;
}
/** What a note says, without its title and what stands under it. */
export const bodyOf = (text: string): string => headed(text).body.replace(/^<!-- memory-use .*-->\s*$/gm, "").replace(/^#\s+.+\n+/, "").replace(/^(?:>.*\n)+/, "").trim();
