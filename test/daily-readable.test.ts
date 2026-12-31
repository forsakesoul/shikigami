// The report that can be read from top to bottom: where its lines come from, what is said of how far a change got, and several days in one. All made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Answer } from "../src/confined.ts";
import { commits } from "../src/daily-git.ts";
import { likeliest } from "../src/daily-pick.ts";
import { chains, makeWeek, wanted, weekOf } from "../src/daily-week.ts";
import { Ledger, lay, make, question, take, terse, type Asked, type Day, type Deps, type Matter, type Report, type Work } from "../src/daily.ts";
import { dailyRound } from "../src/platforms/oncall-daily.ts";
import { History } from "../src/sessions/history.ts";

const DAY = "2026-12-28", at = (h: number, m = 0, d = 28) => new Date(2026, 11, d, h, m).getTime(), signal = new AbortController().signal;
let ledger: Ledger, dir: string, now: number;
beforeEach(() => { ledger = new Ledger(":memory:"); dir = mkdtempSync(join(tmpdir(), "daily-")); now = at(5, 0, 29); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const work = (text: string, more: Partial<Work> = {}): Work => ({ id: "claude-1", name: "Export", project: "tide", text, at: at(10), ...more });
const day = (list: Work[]): Day => ({ words: [], work: list, decided: [], open: [] });
const said = (more: object = {}) => ({ title: "Export", topic: "Export", outcome: "The export takes 4 seconds instead of 40", stage: null, guarded: false, state: "done", waits: null, people: [], lines: [1], again: null, ...more });
const answer = (matters: object[], names: object[] = []): Answer => ({ ok: true, text: JSON.stringify({ headline: "", names, matters }) });
const deps = (got: Day, say: (q: string) => Answer): Deps => ({ now: () => now, ledger, lang: () => "en", ask: async (q) => say(q), gather: async () => got, sent: async () => [] });
const one = (list: Work[], more: object) => { const a = lay([], list, []); return take(JSON.stringify({ headline: "", names: [], matters: [said(more)] }), a, DAY, ledger)!.matters[0]; };

test("each turn that ended counts, not only the last, and never the text in between", () => {
  const id = "01a2c725-0000-7000-8000-000000000001", root = join(dir, "projects", "-tmp-tide"), row = (text: string, h: number, stop: string | null) => JSON.stringify({ type: "assistant", timestamp: new Date(at(h)).toISOString(), message: { role: "assistant", stop_reason: stop, content: [{ type: "text", text }] } });
  mkdirSync(root, { recursive: true });
  const old = Array.from({ length: 3000 }, (_, i) => row("old " + i, -40, "end_turn"));
  writeFileSync(join(root, id + ".jsonl"), [...old, row("Export is faster", 9, "end_turn"), row("let me look", 10, "tool_use"), row("Search is in\n[ocs-status: done] search merged", 11, "end_turn"), row("tomorrow", 30, "end_turn")].join("\n") + "\n");
  const h = new History({ claude: dir, codex: join(dir, "none"), db: join(dir, "home", "sessions.sqlite") });
  h.glance(); h.read();
  const got = h.turns("claude-" + id, at(4), at(4, 0, 29)).map((x) => x.text).join("\n");
  expect(got).toContain("Export is faster");
  expect(got).toContain("Search is in");
  expect(got).not.toMatch(/old|let me look|tomorrow/);
});

test("commits: one's own, a merge with what it brought in, and a tag for what went out; nothing leaves the Mac", async () => {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
  const git = (args: string[], h: number, who = "ann") => { const when = new Date(at(h)).toISOString(), r = Bun.spawnSync(["git", "-C", dir, "-c", "commit.gpgsign=false", "-c", "user.name=" + who, "-c", "user.email=" + who + "@example.com", ...args], { env: { ...env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } }); if (r.exitCode !== 0) throw new Error(r.stderr.toString()); };
  git(["init", "-b", "main"], 1); git(["config", "user.email", "ann@example.com"], 1); git(["config", "user.name", "ann"], 1);
  git(["commit", "--allow-empty", "-m", "Yesterday"], -10);
  git(["switch", "-c", "feat/export"], 9); git(["commit", "--allow-empty", "-m", "Export in pages"], 9); git(["commit", "--allow-empty", "-m", "Export: test"], 10);
  git(["switch", "main"], 10); git(["commit", "--allow-empty", "-m", "Somebody else"], 10, "bob"); git(["merge", "--no-ff", "-m", "Merge branch 'feat/export'", "feat/export"], 11); git(["tag", "v1.2.0"], 11);
  git(["commit", "--allow-empty", "-m", "Fix the footer"], 12);
  const got = (await commits(dir, at(4), at(4, 0, 29), signal))!, all = JSON.stringify(got);
  expect(all).toContain("Export in pages");
  expect(all).not.toMatch(/Yesterday|Somebody else/);
  // The merge and its commits are one line.
  expect(got.filter((c) => c.text.includes("Export"))).toHaveLength(1);
  expect(got.find((c) => c.text.includes("Export"))).toMatchObject({ merged: expect.any(String), tag: "v1.2.0" });
  expect(got.find((c) => c.text === "Fix the footer")!.tag).toBeUndefined();
  expect(await commits(join(dir, "nowhere"), at(4), at(5), signal)).toBeUndefined();
});

test("how far it got is said only where a line shows it: merged is not live", () => {
  expect(one([work("Export merged to main")], { stage: "live" })?.stage).toBeUndefined();
  expect(one([work("Export merged to main")], { stage: "merged" })?.stage).toBe("merged");
  expect(one([work("Export is faster")], { stage: "test" })?.stage).toBeUndefined();
  expect(one([work("Export in pages", { id: "", commit: true, merged: "main", tag: "v1.2.0" } as never)], { stage: "live" })?.stage).toBe("live");
});

test("what tells of a hole is marked, also when the AI does not say so", () => {
  expect(one([work("Closed the page")], { guarded: true })?.guarded).toBe(true);
  expect(one([work("3 pages")], { outcome: "3 internal pages can still be opened by anybody: exposed" })?.guarded).toBe(true);
  expect(one([work("3 个内部页面")], { outcome: "3 个内部页面仍可从外网访问" })?.guarded).toBe(true);
  expect(one([work("Export")], {})?.guarded).toBeUndefined();
});

test("a project gets the name that its lines give it, once and for all, and never a made-up one", async () => {
  const list = [work("Tide Pool: export is faster"), work("Tide Pool: search is in", { at: at(11) })];
  let q = "";
  await make(deps(day(list), (x) => { q = x; return answer([said()], [{ project: "tide", name: "Ocean" }, { project: "other", name: "Tide Pool" }]); }), DAY, signal);
  expect(q).toContain('Unnamed: ["tide"]');
  expect(ledger.names()).toEqual({});
  ledger.call("tide", "Tide Pool"); ledger.call("tide", "Another");
  expect(ledger.names()).toEqual({ tide: "Tide Pool" });
});

test("with too much to read, every session keeps its share and its last word", () => {
  const all = [...Array.from({ length: 400 }, (_, i) => work("step " + i + " of the long one", { at: at(9) + i * 1000 })), work("Search is done", { id: "claude-2", at: at(9) })];
  const got = likeliest(all, 2000, (w) => w.id);
  expect(got.map((w) => w.text)).toContain("Search is done");
  expect(got.map((w) => w.text)).toContain("step 399 of the long one");
  expect(got.reduce((n, w) => n + w.text.length, 0)).toBeLessThanOrEqual(2000);
});

test("while the day goes on each line is read once, and what is known stays", async () => {
  const asked: string[] = [];
  now = at(12);
  await make(deps(day([work("Export is faster")]), (q) => { asked.push(q); return answer([said()]); }), DAY, signal);
  now = at(15);
  const r = (await make(deps(day([work("Export is faster"), work("Search is in", { id: "claude-2", name: "Search", at: at(14) })]), (q) => { asked.push(q); return answer([said({ title: "Search", topic: "Search", outcome: "Search finds names too", lines: [(JSON.parse(q.split("\n").find((l) => l.includes("Search is in"))!) as { n: number }).n] })]); }), DAY, signal))!;
  expect(asked).toHaveLength(2);
  expect(r.matters.map((m) => m.title).sort()).toEqual(["Export", "Search"]);
});

const matter = (id: string, more: Partial<Matter> = {}): Matter => ({ id, title: id, topic: "Shop", outcome: id + " works", state: "done", who: "", name: "", others: [], group: false, where: "", app: "", chat: "", session: "claude-1", sent: 0, life: false, from: at(9), to: at(10), project: "tide", ...more }) as Matter;
const report = (d: string, matters: Matter[], more: Partial<Report> = {}) => ledger.put({ day: d, made: at(5, 0, Number(d.slice(8)) + 1), headline: "", matters, decided: [], open: [], tries: 1, way: 2, ...more } as Report);

test("old reports of the last 7 days are written anew, older ones stay, and trouble keeps what was there", async () => {
  report("2026-12-10", [matter("a")], { way: undefined }); report(DAY, [matter("b", { topic: undefined })], { way: undefined });
  expect(terse(ledger, "2026-12-01", now)).toBe(DAY);
  await make(deps(day([work("b works")]), () => ({ ok: false, why: "slow" })), DAY, signal);
  expect(ledger.report(DAY)!.matters.map((m) => m.title)).toEqual(["b"]);
  await make(deps(day([work("b works")]), () => answer([said({ title: "b" })])), DAY, signal);
  expect(ledger.report(DAY)).toMatchObject({ way: 2, matters: [{ topic: "Export" }] });
  expect(terse(ledger, "2026-12-01", now)).toBeUndefined();
});

test("a week: one matter over several days once and as it stood last, from the reports alone", async () => {
  report("2026-12-25", [matter("pay", { stage: "test", state: "open", outcome: "Payments in parts are in testing" })]);
  report("2026-12-26", [matter("pay2", { first: "pay", stage: "live", outcome: "Payments in parts are open to all" }), matter("footer"), matter("trip", { life: true })]);
  report(DAY, [matter("header"), matter("wait", { state: "waits", waits: "me" })]);
  const list = chains(ledger, "2026-12-22", DAY, now);
  expect(list.find((c) => c.days.length === 2)).toMatchObject({ stage: "live", last: { outcome: "Payments in parts are open to all" } });
  expect(wanted(ledger, "2026-12-22", DAY, now)).toBe(true);
  let q = "";
  const row = (text: string) => (JSON.parse(q.split("\n").find((l) => l.startsWith("{") && l.includes(text))!) as { n: number }).n;
  await makeWeek(deps(day([]), (x) => { q = x; return { ok: true, text: JSON.stringify({ headline: "Payments went live", entries: [
    { project: "tide", topic: "Shop", text: "Payments in parts are open to all", stage: "live", of: [row("in parts")] },
    { project: "tide", topic: "Pages", text: "The header and the footer work, 2 fixes", stage: "live", of: [row("header"), row("footer"), 99] },
    { project: "tide", topic: "Pages", text: "Saved 900 hours", stage: null, of: [row("wait works")] },
  ] }) }; }), "2026-12-22", DAY, signal);
  expect(q).not.toContain("trip");
  const w = weekOf(ledger, "2026-12-22", DAY)!;
  // Two entries: a number that no day gives is not taken, nor a stage that none of them has.
  expect(w.entries.map((e) => [e.text, e.stage])).toEqual([["Payments in parts are open to all", "live"], ["The header and the footer work, 2 fixes", undefined]]);
  expect(wanted(ledger, "2026-12-22", DAY, now)).toBe(false);
  report(DAY, [matter("header"), matter("more")], { made: now + 1 });
  expect(wanted(ledger, "2026-12-22", DAY, now)).toBe(false);
  expect(wanted(ledger, "2026-12-22", DAY, now + 4 * 3_600_000)).toBe(true);
});

test("a week that the AI does not manage still shows every matter, and is not asked for ever", async () => {
  report("2026-12-27", [matter("a")]); report(DAY, [matter("b")]);
  for (let i = 0; i < 3; i++) { await makeWeek(deps(day([]), () => ({ ok: false, why: "slow" })), "2026-12-22", DAY, signal); now += 2 * 3_600_000; }
  expect(weekOf(ledger, "2026-12-22", DAY)).toMatchObject({ entries: [], trouble: "slow" });
  expect(wanted(ledger, "2026-12-22", DAY, now)).toBe(false);
});

test("private life alone asks nobody, and the look that a week hurries on rests after trouble", async () => {
  report("2026-12-27", [matter("a", { life: true })]); report(DAY, [matter("b", { life: true })]);
  let n = 0;
  const d = deps(day([]), () => { n++; return { ok: false, why: "slow" }; }), look = () => dailyRound(d, "2026-12-20", { looked: now }, signal, async () => {});
  ledger.setMark("week", "2026-12-22 " + DAY);
  expect([await look(), n, wanted(ledger, "2026-12-22", DAY, now)]).toEqual([0, 0, false]);
  report(DAY, [matter("c")], { made: now + 1 });
  now += 4 * 3_600_000;
  ledger.setMark("week", "2026-12-22 " + DAY);
  expect([await look(), n]).toEqual([3_600_000, 1]);
});

test("somebody without code and with chats only is asked the same way, without a word on commits in the lines", () => {
  const a = lay([{ app: "wechat", chat: "c", where: "Mina", direct: true, id: "m1", at: at(10), who: "u", name: "Mina", text: "The invoice is sent", mine: true, agent: true, by: "claude-1" } as never], [], []) as Asked;
  const q = question(a, "en", DAY);
  expect(q.split("\nLines:\n")[1]).not.toMatch(/commit|merge/);
});
