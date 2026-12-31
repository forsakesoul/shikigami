// The server of the anonymous count: only what is on the list gets in, and only sums stay.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { checked, week, type Report } from "../stats/fields.ts";
import server, { type Env } from "../stats/worker.ts";

const good: Report = { v: 1, shikigami: "0.85.0", app: "0.27.0", system: "darwin", chip: "arm64", language: "zh", chats: ["lark", "wechat"], oncall: true, first_this_week: true, first_this_month: false, installed: "before" };
const full: Report = { ...good, v: 2, step: "oncall", sent: true, drafted: false, faults: ["read", "ai"], ai: "both" };
let db: Database, open = true, asked: string[] = [], said: unknown[] = [];
const env: Env = {
  DB: { prepare: (sql) => ({ bind: (...v) => ({ run: async () => db.query(sql).run(...(v as string[])) }) }) },
  LIMIT: { limit: async ({ key }) => { asked.push(key); return { success: open }; } },
};
const log = { ...console };
beforeEach(() => { db = new Database(":memory:"); db.exec(readFileSync(new URL("../stats/schema.sql", import.meta.url), "utf8")); open = true; asked = []; said = []; for (const k of ["log", "warn", "error", "info"] as const) console[k] = (...x) => { said.push(x); }; });
afterEach(() => { Object.assign(console, log); db.close(); });
async function send(x: unknown, { country = "JP" as unknown, path = "/v1", method = "POST" } = {}) {
  const text = typeof x === "string" ? x : JSON.stringify(x);
  const r = new Request("https://stats.test" + path, { method, ...(method === "GET" ? {} : { body: text }), headers: { "cf-connecting-ip": "203.0.113.7", "user-agent": "secret-agent" } });
  return (await server.fetch(Object.assign(r, { cf: { country } }), env)).status;
}
const kept = () => db.query("select * from days").all() as { day: string; n: string }[];

test("a report becomes sums and is not kept itself", async () => {
  const now = Date.now();
  expect(await send(good)).toBe(204);
  expect(await send({ ...good, shikigami: "0.86.0", app: "", chats: [], oncall: false, first_this_week: false })).toBe(204);
  expect(kept().map((x) => x.day)).toEqual([new Date(now).toISOString().slice(0, 10)]);
  expect(JSON.parse(kept()[0]!.n)).toEqual({
    computers: 2, week: 1, "version:0.85.0": 1, "version:0.86.0": 1, "app:0.27.0": 1, "app:none": 1, "system:darwin-arm64": 2, "language:zh": 2,
    "country:JP": 2, "chat:lark": 1, "chat:wechat": 1, "chat:none": 1, "oncall:on": 1, "oncall:off": 1, ["kept:before>" + week(now)]: 1,
  });
});

test("reports of the first and of the second explanation are both taken", async () => {
  expect([await send(good), await send(full), await send({ ...full, sent: false, drafted: true, faults: [], ai: "codex", step: "installed" })]).toEqual([204, 204, 204]);
  const n = JSON.parse(kept()[0]!.n);
  expect(n.computers).toBe(3);
  expect(Object.fromEntries(Object.entries(n).filter(([k]) => /^(step|sent|drafted|fault|ai):/.test(k)))).toEqual({
    "step:oncall": 1, "step:installed": 1, "sent:yes": 1, "sent:no": 1, "drafted:no": 1, "drafted:yes": 1, "fault:read": 1, "fault:ai": 1, "fault:none": 1, "ai:both": 1, "ai:codex": 1,
  });
});

test("neither the address nor the User-Agent is stored or printed", async () => {
  await send(good);
  expect(asked).toEqual(["203.0.113.7"]); // only the limiter gets it
  expect(JSON.stringify(kept())).not.toMatch(/203\.0|secret/);
  expect(said).toEqual([]);
});

test("one field more or less, or a value that is not on the list, is refused", async () => {
  const { oncall: _, ...less } = good;
  for (const bad of [
    { ...good, id: "x" }, less, { ...good, v: 2 }, { ...good, v: 3 }, { ...good, v: 0 }, { ...good, v: "1" }, { ...full, v: 1 }, { ...good, step: "oncall" }, { ...full, v: 3 }, { ...full, step: "paid" }, { ...full, sent: 3 }, { ...full, faults: ["ECONNRESET at 10.0.0.1"] }, { ...full, faults: ["ai", "ai"] }, { ...full, ai: "gpt" }, { ...good, shikigami: "0.85.0-me" }, { ...good, shikigami: "1.2.3\"" }, { ...good, app: null }, { ...good, system: "Darwin" }, { ...good, chip: "arm" },
    { ...good, language: "zh-CN" }, { ...good, chats: ["lark", "lark"] }, { ...good, chats: ["Company"] }, { ...good, chats: "lark" }, { ...good, oncall: 1 }, { ...good, first_this_week: "true" },
    { ...good, installed: "2026-W51" }, { ...good, installed: "2099-W01" }, { ...good, installed: "2027-W60" }, [good], null, "no json",
  ]) expect(await send(bad)).toBe(400);
  expect(kept()).toEqual([]);
});

test("too long, too often, or elsewhere", async () => {
  expect(await send(JSON.stringify(good) + " ".repeat(1024))).toBe(400);
  expect(await send(good, { path: "/" })).toBe(404);
  expect(await send(good, { method: "GET" })).toBe(405); // nothing can be read
  open = false;
  expect(await send(good)).toBe(429);
  expect(kept()).toEqual([]);
});

test("a country that is none is not guessed", async () => {
  for (const country of [null, "T1", "japan", 5]) await send(good, { country });
  expect(JSON.parse(kept()[0]!.n)["country:XX"]).toBe(4);
});

test("made-up versions do not grow the row without end", async () => {
  for (let i = 0; i < 230; i++) await send({ ...good, shikigami: "1." + i + ".0" });
  await send({ ...good, shikigami: "1.0.0" });
  const n = JSON.parse(kept()[0]!.n);
  expect(Object.keys(n).filter((k) => k.startsWith("version:")).length).toBe(201);
  expect([n["version:other"], n["version:1.0.0"], n.computers]).toEqual([30, 2, 231]);
});

test("weeks are those of the calendar, in UTC", () => {
  const w = (d: string) => week(Date.parse(d));
  expect([w("2026-12-21"), w("2026-12-27T23:59:59Z"), w("2026-12-28"), w("2027-01-03"), w("2027-01-04"), w("2028-01-01")]).toEqual(["2026-W52", "2026-W52", "2026-W53", "2026-W53", "2027-W01", "2027-W52"]);
  expect(checked({ ...good, installed: week(Date.now()) })).not.toBeNull();
});
