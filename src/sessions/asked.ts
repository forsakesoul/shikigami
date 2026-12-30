// How often Claude Code sessions stop for the user in their own tab, by day: with a question put to them, or with a turn that
// ends in "[ocs-status: needs-user]". Only when it was is kept: neither what was asked nor what was answered.
import { closeSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { byHand, lines, roots, type Roots } from "./history.ts";

/** waits: it stopped for them, and they have not typed since. Saying so again in the next turn is no second time. */
type One = { end: number; waits: boolean; stops: Record<string, number> };
const DAY = 86_400_000, KEEP = 8 * DAY;
const NEEDS = /^\[ocs-status: ?needs-user\]/m, IN_CODE = /\bAskUserQuestion\s*\(/;
function look(line: Buffer, into: One): void {
  const stops = line.includes("needs-user") || line.includes("AskUserQuestion");
  // Most lines are the output of tools: cheap to skip, dear to parse.
  if (!stops && (!into.waits || !line.includes('"type":"user"') || line.includes('"toolUseResult"') || line.includes('"type":"tool_result"'))) return;
  let o: any;
  try { o = JSON.parse(line.toString("utf8")); } catch { return; }
  if (o.isSidechain) return;
  if (o.type === "user") { if (byHand(o)) into.waits = false; return; }
  const at = Date.parse(o.timestamp);
  if (o.type !== "assistant" || !(at > 0) || !Array.isArray(o.message?.content)) return;
  for (const c of o.message.content) {
    const asks = c?.type === "tool_use" && (c.name === "AskUserQuestion" || (c.name === "REPL" && IN_CODE.test(String(c.input?.code ?? "")))), needs = c?.type === "text" && NEEDS.test(String(c.text));
    if (asks) into.stops[String(c.id)] = at; // it is answered on the spot
    else if (needs && !into.waits) { into.stops[String(o.uuid)] = at; into.waits = true; }
  }
}
/** When they stopped, in the last days. The first look reads for a minute or more, so it lets others work in between. A conversation that goes on in another file has the same steps again: they count once. */
export async function stopsInTabs(since: number, at: Roots = roots(), now = Date.now()): Promise<number[]> {
  let worked = performance.now();
  const file = join(dirname(at.db), "stops-in-tabs.json"), base = join(at.claude, "projects");
  let had: Record<string, One> = {};
  try { had = JSON.parse(readFileSync(file, "utf8")) as Record<string, One>; } catch { /* the first look */ }
  const next: Record<string, One> = {};
  let folders: string[] = [];
  try { folders = readdirSync(base); } catch { /* no Claude Code */ }
  for (const folder of folders) {
    let files: string[];
    try { files = readdirSync(join(base, folder)).filter((f) => f.endsWith(".jsonl")); } catch { continue; }
    for (const f of files) {
      const key = folder + "/" + f, path = join(base, folder, f);
      try {
        if (now - statSync(path).mtimeMs > KEEP) continue;
        const fd = openSync(path, "r");
        try {
          const size = fstatSync(fd).size, was = had[key], one: One = was && was.end <= size ? { ...was, stops: { ...was.stops } } : { end: 0, waits: false, stops: {} };
          for (const l of lines(fd, one.end, size)) {
            one.end = l.end; look(l.line, one);
            if (performance.now() - worked > 40) { await Bun.sleep(5); worked = performance.now(); }
          }
          one.stops = Object.fromEntries(Object.entries(one.stops).filter(([, t]) => now - t < KEEP));
          next[key] = one;
        } finally { closeSync(fd); }
      } catch { /* gone meanwhile */ }
    }
  }
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file + "." + process.pid, JSON.stringify(next), { mode: 0o600 });
    renameSync(file + "." + process.pid, file);
  } catch { /* counted again the next time */ }
  return [...new Map(Object.values(next).flatMap((x) => Object.entries(x.stops))).values()].filter((t) => t >= since && t <= now).sort((a, b) => a - b);
}
