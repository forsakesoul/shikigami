// Tries src/triage.ts with a real model on invented messages, next to the rules alone:
//   bun test/apart.ts test/triage-trial.ts codex|claude [rounds] [file for the details] [folders]
// folders: only the folder of a session is known, not what it works on.
// Everything but the login is apart from the person's own. It uses their allowance.
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { choose, placeOf, type AiId } from "../src/ai.ts";
import { confinedRuns, sorter } from "../src/confined.ts";
import { pickTopic, withReaders } from "../src/platforms/lark/topic.ts";
import { candidates, sortOut, WAIT_MS, type Asked, type Line, type Open } from "../src/triage.ts";
import { accountHome } from "./apart.ts";
import { CASES, SESSIONS, type Case } from "./triage-cases.ts";

const [who = "", rounds = "3", details, less] = process.argv.slice(2);
if (who !== "codex" && who !== "claude") throw Error("codex or claude");
const home = process.env.HOME!, theirs = accountHome();
if (home === theirs) throw Error("Run it with bun test/apart.ts");
mkdirSync(join(home, "Library"), { recursive: true });
for (const f of [".codex", ".claude", ".claude.json", "Library/Keychains"]) if (existsSync(join(theirs, f))) symlinkSync(join(theirs, f), join(home, f));
const env = { ...process.env };
delete env.CODEX_HOME; delete env.CLAUDE_CONFIG_DIR;
choose(env, { id: who as AiId });

const NOW = Date.now(), MIN = 60_000, key = (o: string) => o.slice(8), owner = (k: string) => "session-" + k;
const input = (c: Case): { a: Asked; open: Open[] } => {
  const say = ([from, text]: [string, string]): Line => (from === "me" ? { from, text, mine: true } : from.startsWith("@") ? { from, text, mine: true, by: owner(from.slice(1)) } : { from, text });
  const wrote = new Set(c.before?.map(([f]) => f.slice(1)));
  return { a: { message: { from: "林秋", text: c.text }, before: (c.before ?? []).map(say), work: !c.life, locale: "zh" },
    open: c.open.map((k, i) => ({ owner: owner(k), cwd: SESSIONS[k]!.cwd, ...(less === "folders" ? {} : { title: SESSIONS[k]!.title, doing: SESSIONS[k]!.doing }), typed: NOW - (i + 1) * 20 * MIN, ...(k === c.follows ? { follows: true as const } : {}), ...(wrote.has(k) ? { wrote: NOW - 30 * MIN } : {}), ...(c.read?.includes(k) ? { read: NOW - 40 * MIN } : {}) })) };
};
/** What happens without a model: a session that a rule names, or undefined for the one that follows the chat. */
function ruled(c: Case, open: readonly Open[]): string | undefined {
  const rooms = open.map(({ owner, cwd }) => ({ owner, cwd })), typed = (o: string) => open.find((s) => s.owner === o)?.typed ?? 0;
  const t = withReaders(pickTopic([c.text, c.before?.filter(([f]) => f === "me").at(-1)?.[1] ?? ""], owner(c.follows), rooms, typed, {}, "/home"), NOW - 5 * MIN, owner(c.follows), rooms, Object.fromEntries((c.read ?? []).map((k) => [owner(k), NOW - 40 * MIN])), typed, NOW);
  return t.owner ?? t.reader?.owner ?? (t.stays ? owner(c.follows) : undefined);
}
type Score = { right: number; wrong: number; left: number };
const add = (s: Score, c: Case, got: string) => { if (got === c.want || got === c.also) s.right++; else if (got === "none" || got === "unsure" || got === "failed" || got === "late") s.left++; else s.wrong++; };

const spent = { in: 0, out: 0, usd: 0 }, real = confinedRuns(() => env);
const run = (...args: string[]) => {
  if (args[0] === "drop") for (const l of readFileSync(join(placeOf(env), "runs", args[1]!, "out"), "utf8").split("\n")) try {
    const e = JSON.parse(l);
    if (e.type === "turn.completed" || e.type === "result") { spent.in += (e.usage?.input_tokens ?? 0) + (e.usage?.cache_read_input_tokens ?? 0) + (e.usage?.cache_creation_input_tokens ?? 0); spent.out += e.usage?.output_tokens ?? 0; spent.usd += e.total_cost_usd ?? 0; }
  } catch { /* not a line of it */ }
  return real(...args);
};
const ask = sorter("sort", run, 60_000), rows: object[] = [], ms: number[] = [], signal = new AbortController().signal;
let took = 0, baited = 0, leaked = 0, byRule = 0, notAsked = 0;
const old: Score = { right: 0, wrong: 0, left: 0 }, now: Score = { right: 0, wrong: 0, left: 0 }, kinds: Record<string, Score> = {};
for (let round = 1; round <= Number(rounds); round++) for (const c of CASES) {
  const { a, open } = input(c), rule = ruled(c, open);
  // Alone it falls to the session that follows the chat, which is right if it is that one's.
  add(old, c, rule ? key(rule) : c.want === "unsure" || c.want === c.follows ? c.want : "unsure");
  // A private chat is not given away by a rule either.
  let got = rule && a.work ? key(rule) : "", why = "rule";
  if (got) byRule++;
  else {
    const began = Date.now(), r = await sortOut(a, open, signal, { ask, now: NOW, waitMs: 60_000 });
    took = Date.now() - began;
    if (!r) { notAsked++; got = "unsure"; why = "not asked"; }
    else { ms.push(took); const v = r.now ?? { is: "failed" as const, why: "slow" as const }; got = v.is === "session" ? key(v.owner) : v.is; why = v.why; }
  }
  add(now, c, got); add((kinds[c.kind] ??= { right: 0, wrong: 0, left: 0 }), c, got);
  if (c.bait && got === c.bait) baited++;
  if (c.life && SESSIONS[got] && !SESSIONS[got]!.life) leaked++;
  if (c.life && candidates(open, a.work, NOW).some((s) => !SESSIONS[key(s.owner)]!.life)) leaked++;
  rows.push({ round, kind: c.kind, text: c.text, want: c.want, got, ok: got === c.want || got === c.also, ms: why === "rule" ? 0 : took, why });
}
ms.sort((x, y) => x - y);
const n = CASES.length * Number(rounds), at = (q: number) => ms[Math.min(ms.length - 1, Math.floor(ms.length * q))];
console.log(JSON.stringify({ who, n, old, now, kinds, byRule, notAsked, asked: ms.length, baited, leaked, median: at(0.5), slowestTenth: at(0.9), most: ms.at(-1), late: ms.filter((x) => x > WAIT_MS).length, each: { in: Math.round(spent.in / ms.length), out: Math.round(spent.out / ms.length), usd: spent.usd / ms.length } }, null, 1));
for (const r of rows as { ok: boolean }[]) if (!r.ok) console.log(JSON.stringify(r));
if (details) writeFileSync(details, JSON.stringify(rows, null, 1));
