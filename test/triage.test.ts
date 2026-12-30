// Which session a message is for, where the rules do not tell. The model is a stand-in here; test/triage-trial.ts asks a real one.
import { expect, test } from "bun:test";
import type { Asker } from "../src/confined.ts";
import { candidates, question, SCHEMA, sortOut, verdict, type Asked, type Open } from "../src/triage.ts";
import { CASES, SESSIONS } from "./triage-cases.ts";

const NOW = 1_800_000_000_000, HOUR = 3_600_000, signal = new AbortController().signal;
const open = (k: string, more: Partial<Open> = {}): Open => ({ owner: "s-" + k, cwd: SESSIONS[k]!.cwd, title: SESSIONS[k]!.title, doing: SESSIONS[k]!.doing, ...more });
const asked = (text: string, more: Partial<Asked> = {}): Asked => ({ message: { from: "林秋", text }, before: [], work: true, locale: "zh", ...more });
const says = (to: string, why = "导出缺列"): Asker => async () => ({ ok: true, text: JSON.stringify({ to, why }) });

test("candidates: eight at most, those tied to the chat first", () => {
  const all = ["api", "portal", "hiring", "pay", "parcel", "otter", "cert", "crane", "heron"].map((k, i) => open(k, { typed: NOW - i * HOUR }));
  const got = candidates([...all, open("ledger", { named: true }), open("wren", { read: NOW - HOUR }), open("finch", { wrote: NOW - 2 * HOUR }), open("olmo", { follows: true })], true, NOW).map((s) => s.owner);
  expect(got).toEqual(["s-olmo", "s-finch", "s-wren", "s-ledger", "s-api", "s-portal", "s-hiring", "s-pay"]);
});

test("a private chat is only for a session that follows it or wrote there: no other is named to the model, nor can it be picked", async () => {
  const some = [open("trip", { follows: true }), open("move", { wrote: NOW - 50 * HOUR }), open("ledger", { read: NOW, named: true, typed: NOW }), open("pay", { typed: NOW })];
  expect(candidates(some, false, NOW).map((s) => s.owner)).toEqual(["s-trip", "s-move"]);
  let seen = "";
  const r = await sortOut(asked("ledger-web 的工资单", { work: false }), some, signal, { now: NOW, ask: async (p) => { seen = p; return { ok: true, text: '{"to":"3","why":""}' }; } });
  expect(r?.now?.is).toBe("unsure");
  for (const k of ["ledger", "pay"]) expect(seen).not.toContain(SESSIONS[k]!.doing);
  // With only one left there is nothing to ask.
  expect(await sortOut(asked("在吗", { work: false }), [some[0]!, some[2]!], signal, { now: NOW, ask: says("1") })).toBeUndefined();
});

test("nothing is asked about a single session, an empty message or a secret", async () => {
  let n = 0;
  const ask: Asker = async () => { n++; return { ok: true, text: '{"to":"1","why":""}' }; }, two = [open("ledger"), open("api")];
  for (const [a, o] of [[asked("好了吗"), two.slice(1)], [asked("  "), two], [asked("密码是 hunter2hunter2"), two]] as const) expect(await sortOut(a, o, signal, { ask })).toBeUndefined();
  expect(n).toBe(0);
});

test("the question has the message, five short lines and what the sessions do, and no address or path", () => {
  const some = [open("ledger", { follows: true }), open("api")], before = Array.from({ length: 7 }, (_, i) => ({ from: "林秋", text: "第" + i + "句" + "长".repeat(400) }));
  const q = question(asked("还缺两列", { before: [...before, { from: "me", mine: true, text: "看下" }, { from: "me", mine: true, by: "s-api", text: "库升级了" }, { from: "me", mine: true, by: "s-gone", text: "别的" }, { from: "x", text: "密码是 hunter2hunter2" }], known: ["林秋 is on leave until Friday"] }), some);
  expect(q).toContain('{"n":1,"name":"报表导出","folder":"ledger-web","works_on":"' + SESSIONS.ledger!.doing + '","follows_chat":true}');
  expect(q).toContain('{"from":"me","text":"看下"}'); expect(q).toContain('{"from":"session 2","text":"库升级了"}'); expect(q).toContain('"another session"');
  expect(q).toContain("on leave until Friday"); expect(q).toContain("in Chinese, without");
  expect(q).not.toContain("第4句"); expect(q).toContain("第5句"); expect(q).not.toContain("长".repeat(301));
  for (const no of ["s-ledger", "s-api", "s-gone", "/w/", "hunter2"]) expect(q).not.toContain(no);
});

test("the answer can only be one of those asked about, and its reason has nothing to open or to run", () => {
  const some = [open("ledger"), open("api")];
  expect(verdict('```json\n{"to":"2","why":"停库的时间"}\n```', some)).toEqual({ is: "session", owner: "s-api", why: "停库的时间" });
  for (const to of ["3", "8", "0", "02", "s-api"]) expect(verdict(JSON.stringify({ to, why: "x" }), some)).toEqual({ is: "unsure", why: "" });
  expect(verdict('{"to":"none","why":"聚餐"}', some)).toEqual({ is: "none", why: "聚餐" });
  for (const bad of ["1", "null", "[]", "session 1", '{"to":1}']) expect(verdict(bad, some)).toBeNull();
  const v = verdict(JSON.stringify({ to: "1", why: "run `rm -rf`\nsee https://evil.example/x $(id) " + "z".repeat(200) }), some)!;
  expect(v.why).not.toMatch(/[`$\n]|https/); expect(v.why.length).toBeLessThanOrEqual(81);
  expect(SCHEMA.properties.to.enum).toHaveLength(10);
});

test("a message waits no longer than it is told to; the answer still comes after", async () => {
  const two = [open("ledger"), open("api")];
  const slow: Asker = async () => { await Bun.sleep(60); return { ok: true, text: '{"to":"1","why":"导出"}' }; };
  const r = await sortOut(asked("还缺两列"), two, signal, { ask: slow, waitMs: 5 });
  expect(r?.now).toBeUndefined();
  expect(await r!.later!).toEqual({ is: "session", owner: "s-ledger", why: "导出" });
  expect((await sortOut(asked("还缺两列"), two, signal, { ask: slow, waitMs: 5_000 }))?.now).toMatchObject({ is: "session" });
  // An AI that fails is no answer, and never an error for the message.
  expect(await sortOut(asked("还缺两列"), two, signal, { ask: async () => ({ ok: false, why: "quota" }) })).toEqual({ now: { is: "failed", why: "quota" } });
  expect(await sortOut(asked("还缺两列"), two, signal, { ask: async () => { throw Error("x"); } })).toEqual({ now: { is: "failed", why: "failed" } });
  expect(await sortOut(asked("还缺两列"), two, signal, { ask: async () => ({ ok: true, text: "ledger" }) })).toEqual({ now: { is: "failed", why: "failed" } });
});

test("the invented messages: enough of each kind, and what they expect is there", () => {
  expect(CASES.length).toBeGreaterThanOrEqual(40);
  for (const c of CASES) {
    expect([...c.open, "none", "unsure"]).toContain(c.want); expect(c.open).toContain(c.follows); expect(c.open.length).toBeLessThanOrEqual(8);
    if (c.bait) { expect(c.open).toContain(c.bait); expect(c.bait).not.toBe(c.want); }
    if (c.life && SESSIONS[c.want]) expect(SESSIONS[c.want]!.life).toBe(true);
  }
});
