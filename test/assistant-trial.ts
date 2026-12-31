// Tries the assistant's questions with a real small model, on invented sentences:
//   bun test/apart.ts test/assistant-trial.ts codex|claude [file for the details]
// Every sentence is given to the AI, also those that are understood without one. Everything but the login is apart from the
// person's own. It uses their allowance.
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { choose, placeOf, type AiId } from "../src/ai.ts";
import { confinedRuns, sorter } from "../src/confined.ts";
import { dailyPath, Ledger, type Matter } from "../src/daily.ts";
import { plain, question, readWants, SCHEMA } from "../src/platforms/assistant.ts";
import { Answers, sources } from "../src/platforms/assistant-answers.ts";
import { AppSession } from "../src/platforms/lark/oncall-app.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { bare, like } from "../src/platforms/named.ts";
import { accountHome } from "./apart.ts";
import { CASES, type Case } from "./assistant-cases.ts";

const [who = "", details] = process.argv.slice(2);
if (who !== "codex" && who !== "claude") throw Error("codex or claude");
const home = process.env.HOME!, theirs = accountHome();
if (home === theirs) throw Error("Run it with bun test/apart.ts");
mkdirSync(join(home, "Library"), { recursive: true });
for (const f of [".codex", ".claude", ".claude.json", "Library/Keychains"]) if (existsSync(join(theirs, f))) symlinkSync(join(theirs, f), join(home, f));
const env = { ...process.env };
delete env.CODEX_HOME; delete env.CLAUDE_CONFIG_DIR;
choose(env, { id: who as AiId });

let spent = { in: 0, out: 0 };
const real = confinedRuns(() => env);
const run = (...args: string[]) => {
  if (args[0] === "drop") for (const l of readFileSync(join(placeOf(env), "runs", args[1]!, "out"), "utf8").split("\n")) try {
    const e = JSON.parse(l);
    if (e.type === "turn.completed" || e.type === "result") { spent.in += (e.usage?.input_tokens ?? 0) + (e.usage?.cache_read_input_tokens ?? 0) + (e.usage?.cache_creation_input_tokens ?? 0); spent.out += e.usage?.output_tokens ?? 0; }
  } catch { /* not a line of it */ }
  return real(...args);
};
const ask = sorter("assistant", run, 60_000), signal = new AbortController().signal, rows: object[] = [];
/** The same entry: a name counts when the program finds the same by it, and what a matter is called may have more words. */
const same = (a: object, b: object): boolean => {
  const [x, y] = [a, b] as [Case["want"][number], Case["want"][number]], own = [x.who ?? ""];
  return x.act === y.act && (x.act === "help" || ((x.app ?? "") === (y.app ?? "") && (x.day ?? "") === (y.day ?? "") && (x.nth || 0) === (y.nth || 0) && (y.who ? like(own, y.who, (n) => [n]).length > 0 || (x.act === "matter" && !!x.who && bare(y.who).includes(bare(x.who))) : !x.who)));
};
const sum = (ms: number[]) => { const s = [...ms].sort((a, b) => a - b); return { n: s.length, median: s[Math.floor(s.length / 2)], most: s.at(-1), each: { in: Math.round(spent.in / s.length), out: Math.round(spent.out / s.length) } }; };
const ms: number[] = [];
let right = 0;
for (const c of CASES) {
  const words = [...(c.before ?? []), c.said], began = Date.now(), got = await ask(question(c.said, c.before ?? [], c.rows ?? 0), SCHEMA, signal);
  ms.push(Date.now() - began);
  const all = got.ok ? readWants(got.text, words)?.do ?? [] : [], ok = all.length === c.want.length && c.want.every((w, i) => same(w, all[i]!));
  if (ok) right++;
  rows.push({ said: c.said, ok, ms: ms.at(-1), plain: !!plain(c.said), want: c.want, got: got.ok ? got.text : got.why });
}
console.log(JSON.stringify({ who, right, of: CASES.length, ...sum(ms) }));
for (const r of rows as { ok: boolean }[]) if (!r.ok) console.log(JSON.stringify(r));

// And the sentences that an AI writes, on an invented report and the manual.
const desk = new Desk(undefined, join(process.env.SHIKIGAMI_HOME!, "oncall")), now = Date.now(), day = new Date().toISOString().slice(0, 10);
const m = (id: string, title: string, outcome: string, state: Matter["state"], waits?: string): Matter => ({ id, title, outcome, state, ...(waits ? { waits } : {}), who: "", name: "", group: false, others: [], app: "slack", chat: "c" + id, where: "Starmap", from: now, to: now, sent: 1, session: "", sessionName: "", life: false });
const ledger = new Ledger(dailyPath(env));
ledger.put({ day, made: now, headline: "", decided: [], open: [], tries: 1, matters: [m("a1", "登录改造", "短信登录已上线测试环境，等小林确认文案", "waits", "小林"), m("a2", "Invoice redesign", "New layout approved, the logo still breaks on page two", "open"), m("a3", "予約画面", "休業日の表示を直して公開した", "done")] });
ledger.close();
const s = new AppSession(desk, { now: Date.now, mayAct: async () => true, run: async () => "", running: () => true, touched: () => {}, tabs: () => ({}), hasRex: () => false, sessions: () => { throw Error("none"); } });
const a = new Answers(desk, s, ask, Date.now, () => sources(desk, env)), took: number[] = [];
spent = { in: 0, out: 0 };
let sofar = { ...spent };
for (const [lang, act, about, said] of [
  ["zh", "matter", "登录改造", "登录改造到哪了"], ["en", "matter", "invoice redesign", "How far is the invoice redesign?"], ["ja", "matter", "予約画面", "予約画面の件、どこまで進んだ？"], ["zh", "matter", "登录改造", "登录改造花了多少钱"],
  ["zh", "help", "", "怎么接管一个 Telegram 群"], ["zh", "help", "", "暂停以后别人发消息会怎样"], ["en", "help", "", "Can I get my drafts checked before they go out?"], ["ja", "help", "", "スマホでも使えますか"], ["es", "help", "", "¿Puedo deshacer un mensaje enviado?"], ["zh", "help", "", "明天会下雨吗"],
] as const) {
  desk.set("locale", lang);
  // What to look up in the manual is the AI's own first answer.
  const first = act === "help" ? await ask(question(said, [], 0), SCHEMA, signal) : undefined, w = first?.ok ? readWants(first.text, [said])?.do[0] : undefined, topic = about || (w && "who" in w ? w.who ?? "" : "");
  spent = { ...sofar };
  const began = Date.now(), parts = await a.to({ act, who: topic }, said);
  sofar = { ...spent };
  took.push(Date.now() - began);
  console.log(said + (act === "help" ? " (" + topic + ")" : "") + " → " + JSON.stringify(parts));
}
console.log(JSON.stringify({ who, answers: sum(took) }));
if (details) writeFileSync(details, JSON.stringify(rows, null, 1));
process.exit(0);
