// The page of memory and `shikigami recall`, on invented notes, sessions and reports.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Asker } from "../src/confined.ts";
import { dailyPath, Ledger, type Matter } from "../src/daily.ts";
import { mark, rootOf } from "../src/daily-ends.ts";
import { Matters, type Hit } from "../src/matters.ts";
import { answer, folk, memoryPage, itemsOf, noteReader, offBy, recall, sourcesOf } from "../src/platforms/oncall-memory.ts";
import { know } from "../src/platforms/lark/know.ts";
import { AppSession } from "../src/platforms/lark/oncall-app.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { change as putTodo, type Todo } from "../src/todos.ts";
import { note } from "../src/dates.ts";
import { link, setApart } from "../src/platforms/lark/people.ts";
import { History } from "../src/sessions/history.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const T = new Date(2026, 11, 28, 12).getTime(), CLAUDE = "aaaaaaaa-1111-4111-8111-111111111111", NONE = new AbortController().signal;
let desk: Desk, env: NodeJS.ProcessEnv, notes: string, history: History, page: ReturnType<typeof memoryPage>, asks: string[], reply: string;
const open = () => new Matters(":memory:", sourcesOf(() => desk, env, () => history, () => notes));
beforeEach(async () => {
  const home = tempDir("memory-");
  env = { SHIKIGAMI_HOME: join(home, "s"), HOME: home };
  notes = join(home, "notes");
  mkdirSync(join(notes, "work", "archive"), { recursive: true });
  writeFileSync(join(notes, "work", "pay.md"), "# 退款接口\n\n更新：2026-12-28\n\n- 退款超时改成 30 秒\n- 密码：sunflower\n");
  writeFileSync(join(notes, "work", "archive", "old.md"), "# 退款旧笔记\n");
  writeFileSync(join(home, "secret.md"), "# 退款外面的\n");
  symlinkSync(join(home, "secret.md"), join(notes, "work", "link.md"));
  const dir = join(home, "claude", "projects", "-x");
  mkdirSync(dir, { recursive: true });
  const line = (type: string, text: string, i: number) => JSON.stringify({ type, cwd: "/x", sessionId: CLAUDE, timestamp: new Date(T + i * 1000).toISOString(), entrypoint: "cli", ...(type === "user" ? { origin: { kind: "human" } } : {}), message: { role: type, content: text } });
  writeFileSync(join(dir, CLAUDE + ".jsonl"), Array.from({ length: 12 }, (_, i) => line(i % 2 ? "assistant" : "user", i === 3 ? "结论写进 work/pay.md 了" : "看一下退款接口的重试 " + i, i)).join("\n") + "\n");
  history = new History({ claude: join(home, "claude"), codex: join(home, "codex"), db: join(home, "sessions.sqlite") });
  history.glance(); history.read();
  desk = new Desk(undefined, join(home, "s", "oncall"));
  desk.api.identity = () => { throw Error("Lark was asked"); };
  desk.set("locale", "zh");
  setApart(desk, "wechat:wx_gu", "顾言", "call", "老顾", T);
  link(desk, { key: "wechat:wx_gu", app: "wechat", name: "顾言" }, { key: "slack:U0GU00001", app: "slack", name: "Gu Yan" }, "said", T);
  const m: Matter = { id: "a1", title: "退款超时", outcome: "超时改成 30 秒，失败重试两次", state: "done", who: "wechat:wx_gu", name: "顾言", group: false, others: [], app: "wechat", chat: "wx_gu", where: "顾言", from: T, to: T, sent: 1, session: "claude-aaaaaaaa", sessionName: "退款接口", life: false };
  const l = new Ledger(dailyPath(env));
  l.put({ day: "2026-12-28", made: T, headline: "", matters: [m], decided: [], open: [], tries: 1 });
  l.close();
  asks = []; reply = "";
  const ask: Asker = async (q) => { asks.push(q); return { ok: true, text: reply }; };
  page = memoryPage(() => desk, env, ask, open);
});
afterEach(() => { desk.db.close(); history.close(); });

test("without Lark: people by all their names and accounts, notes inside the folder only", async () => {
  await know(desk, ["add", "顾言", "支付渠道"]).catch(() => {});
  expect(folk(desk, "zh")).toMatchObject([{ key: "wechat:wx_gu", keys: ["wechat:wx_gu", "slack:U0GU00001"], name: "顾言" }]);
  expect(folk(desk, "zh")[0]!.names.sort()).toEqual(["Gu Yan", "老顾"]);
  expect(noteReader(() => notes)().map((n) => n.path)).toEqual(["work/pay.md"]);
  expect(noteReader(() => null)()).toEqual([]);
});
test("a matter shows whom, where, the session and the note that the session wrote about", () => {
  expect(page.view("slack:U0GU00001")).toMatchObject({ total: 1, matters: [{ id: "a1", title: "退款超时", people: [{ name: "顾言" }] }] });
  expect(page.view("ou_other")).toMatchObject({ total: 0, matters: [] });
  const one = page.one("a1") as { links: { kind: string; id: string; ref: string; why: string }[]; steps: object[] };
  expect(one.links.map((l) => l.kind + " " + l.id + " " + l.why).sort()).toEqual(["chat wechat:wx_gu asked", "note work/pay.md cited", "person wechat:wx_gu with", "session " + CLAUDE + " worked"]);
  expect(one.links.find((l) => l.kind === "session")!.ref).toBe("claude-aaaaaaaa");
  expect(page.one("nothing")).toBeUndefined();
  const hits = (page.find("退款接口重试") as { hits: Hit[] }).hits;
  expect(hits.map((h) => h.kind)).toContain("session");
  expect(JSON.stringify(page.find("退款 sunflower"))).not.toContain("sunflower");
  expect(asks).toEqual([]); // finding asks no AI
});
test("what the user said is over in the daily report is over here, too", () => {
  const l = new Ledger(dailyPath(env)), r = l.report("2026-12-28")!, day = 86_400_000;
  l.put({ ...r, matters: [{ ...r.matters[0]!, state: "open" }] });
  const m = open();
  m.sync();
  expect(m.get("a1")!.state).toBe("open");
  expect(mark(l, rootOf(r.matters[0]!), true, Date.now())).toBeTrue();
  m.sync(Date.now() + day);
  expect(m.get("a1")!.state).toBe("done");
  l.close(); m.close();
});
test("an answer says where it is from; one with a number of its own, without a source, or about a password is dropped", async () => {
  reply = JSON.stringify({ answer: "超时改成 30 秒", from: [1] });
  expect(await page.answer("退款超时最后怎么定的", "zh", NONE)).toMatchObject({ text: "超时改成 30 秒", from: [{ kind: "matter", ref: "a1" }] });
  expect(asks[0]).not.toContain("sunflower");
  for (const r of [{ answer: "超时改成 45 秒", from: [1] }, { answer: "改了", from: [] }, { answer: null, from: [] }]) { reply = JSON.stringify(r); expect(await page.answer("退款超时最后怎么定的", "zh", NONE)).toEqual({ text: "", from: [] }); }
  const n = asks.length;
  await page.answer("退款系统的密码", "zh", NONE); await page.answer("Where do penguins live?", "en", NONE);
  expect(asks.length).toBe(n);
  const m = open(); m.sync();
  expect(await answer(m, "退款", m.search("退款"), "zh", async () => ({ ok: false, why: "slow" }), NONE)).toBeUndefined();
});
test("the app asks before it forgets, and gets nothing for a paired phone or without the permission", async () => {
  let may = true;
  const make = () => new AppSession(desk, { now: () => T, mayAct: async () => may, run: async () => null, running: () => true, touched: () => {}, tabs: () => new Map(), hasRex: () => false, sessions: () => ({}) as never, doing: () => undefined, names: () => new Map(), memory: page } as never);
  const s = make(), call = (m: object) => s.handle(JSON.stringify({ id: 1, ...m })) as Promise<any>;
  await call({ do: "hello", protocol: 1, locale: "zh" });
  expect(await call({ do: "memory" })).toMatchObject({ error: "unknown" });
  await call({ do: "hello", protocol: 1, locale: "zh", people: true });
  expect((await call({ do: "memory" })).ok).toMatchObject({ total: 1 });
  expect((await call({ do: "memory", who: "wechat:wx_gu" })).ok).toMatchObject({ total: 1 });
  expect((await call({ do: "memory", query: "退款" })).ok.hits.length).toBeGreaterThan(0);
  expect((await call({ do: "memory", matter: "a1" })).ok).toMatchObject({ title: "退款超时" });
  expect(await call({ do: "act", act: { do: "mm-name", id: "a1", text: "退款" } })).toMatchObject({ ok: {} });
  expect(await call({ do: "act", act: { do: "mm-cut", id: "a1", tag: "chat", text: "wechat:wx_gu" } })).toMatchObject({ ok: {} });
  may = false;
  expect(await call({ do: "act", act: { do: "mm-forget", id: "a1" } })).toMatchObject({ error: "readonly" });
  may = true;
  const q = await call({ do: "act", act: { do: "mm-forget", id: "a1" } });
  expect(q.ask).toMatchObject({ name: "退款" });
  expect(page.title("a1")).toBe("退款");
  await call({ do: "confirm", question: q.ask.question });
  expect(await call({ do: "memory", matter: "a1" })).toMatchObject({ error: "gone" });
});
test("shikigami recall: lists, finds, shows, and says what it changed, in four languages", () => {
  const out: string[] = [], path = join(tempDir("recall-"), "m.sqlite"), run = (lang: "zh" | "en" | "ja" | "es", ...a: string[]) => { out.length = 0; return recall(a, lang, () => new Matters(path, sourcesOf(() => desk, env, () => history, () => notes)), (s) => { out.push(s); }); };
  expect([run("zh"), out.join()]).toEqual([0, expect.stringContaining("退款超时: 超时改成 30 秒") as never]);
  expect([run("zh", "退款", "超时"), out.join("\n")]).toEqual([0, expect.stringContaining("笔记  退款接口") as never]);
  expect([run("en", "show", "a1"), out.join("\n")]).toEqual([0, expect.stringContaining("a session wrote about this note") as never]);
  expect([run("en", "--json", "退款超时"), (JSON.parse(out[0]!) as { hits: Hit[] }).hits[0]!.ref]).toEqual([0, "a1"]);
  expect([run("ja", "forget", "a1"), out.join()]).toEqual([0, expect.stringContaining("忘れました") as never]);
  expect([run("es", "xyzzy"), out.join()]).toEqual([0, "No se ha encontrado nada."]);
  expect([run("en", "forget", "a1"), out.join()]).toEqual([1, "No such matter."]);
  // What starts like a command and names no matter is a search.
  expect(run("en", "show", "退款接口")).toBe(0);
  expect(out.join("\n")).toContain("note");
});

test("dates and to-dos come in from any channel, without quotes; the app links, merges and parts", async () => {
  const l = new Ledger(dailyPath(env)), r = l.report("2026-12-28")!, now = Date.now();
  l.put({ ...r, matters: [...r.matters, { ...r.matters[0]!, id: "b1", title: "退款超时复查", outcome: "再看一周", session: "", state: "open" }] });
  l.close();
  note(env, { source: "wechat", chat: "wx_gu", where: "顾言", title: "退款超时上线", day: "2099-01-05", from: { who: "顾言", at: now, quote: "五号上，暗号 quokka" } }, now);
  putTodo(env, now, (s) => { s.todos.push({ id: "t1", key: "k", source: "mail", thread: "x", from: "y", asks: [], who: "林知夏", where: "邮箱", title: "确认退款超时的文档", kind: "do", at: now, made: now, standing: "known", state: "open" } satisfies Todo); });
  const items = itemsOf(desk, env, now);
  expect(items).toMatchObject([{ kind: "date", chat: "wechat:wx_gu", line: "2099-01-05 · 顾言", circle: "life" }, { kind: "todo", ref: "t1", line: "林知夏", circle: "work" }]);
  expect(JSON.stringify(items)).not.toContain("quokka");
  const s = new AppSession(desk, { now: () => T, mayAct: async () => true, run: async () => null, running: () => true, touched: () => {}, tabs: () => new Map(), hasRex: () => false, sessions: () => ({}) as never, doing: () => undefined, names: () => new Map(), memory: page } as never);
  const call = (m: object) => s.handle(JSON.stringify({ id: 1, ...m })) as Promise<any>, act = (x: object) => call({ do: "act", act: { id: "a1", ...x } });
  await call({ do: "hello", protocol: 1, locale: "zh", people: true });
  const one = async () => (await call({ do: "memory", matter: "a1" })).ok;
  expect((await one()).links.filter((x: { kind: string }) => x.kind === "date")).toMatchObject([{ name: "退款超时上线", why: "agreed" }]);
  expect((await one()).maybe.map((x: { kind: string; ref: string }) => x.kind + " " + x.ref).sort()).toEqual(["matter b1", "todo t1"]);
  expect(await act({ do: "mm-yes", tag: "todo", text: "t1" })).toMatchObject({ ok: {} });
  expect(await act({ do: "mm-yes", tag: "matter", text: "b1" })).toMatchObject({ ok: {} });
  expect(await one()).toMatchObject({ parts: [{ id: "b1", name: "退款超时复查" }], maybe: [] });
  expect(await act({ do: "mm-split", text: "b1" })).toMatchObject({ ok: {} });
  expect(await act({ do: "mm-split", text: "b1" })).toMatchObject({ error: "gone" });
  expect(await act({ do: "mm-no", tag: "matter", text: "nothing" })).toMatchObject({ error: "gone" });
  expect((await one()).parts).toEqual([]);
});
test("shikigami recall merges and parts, and says why there is no daily report", () => {
  const l = new Ledger(dailyPath(env)), r = l.report("2026-12-28")!;
  l.put({ ...r, matters: [...r.matters, { ...r.matters[0]!, id: "b1", title: "退款超时复查", outcome: "再看一周" }] });
  l.close();
  const out: string[] = [], path = join(tempDir("recall-"), "m.sqlite"), run = (lang: "zh" | "en" | "ja" | "es", a: string[], off?: "ai" | "paused") => { out.length = 0; const n = recall(a, lang, () => new Matters(path, sourcesOf(() => desk, env, () => history, () => notes)), (s) => { out.push(s); }, () => off); return [n, out.join("\n")] as const; };
  expect(run("zh", ["show", "a1"])[1]).toContain("退款超时复查");
  expect(run("zh", ["yes", "a1", "matter", "b1"])).toEqual([0, expect.stringContaining("退款超时复查") as never]);
  expect(run("en", ["show", "a1"])[1]).toContain("merged into it");
  expect(run("ja", ["split", "a1", "b1"])[0]).toBe(0);
  expect(run("es", ["yes", "a1", "matter", "nada"])).toEqual([1, "No se ha encontrado nada."]);
  expect(run("en", ["yes", "nope", "todo", "t1"])).toEqual([1, "No such matter."]);
  expect(run("en", ["no", "retries", "please"])[0]).toBe(0); // a search
  expect(run("zh", [], "ai")[1]).toStartWith("没有能用的 AI");
  expect(JSON.parse(run("en", ["--json"], "paused")[1])).toMatchObject({ off: "paused" });
  expect(offBy(desk, env, () => [])).toBe("setup");
  desk.set("prepared", T);
  expect(offBy(desk, env, () => [])).toBe("ai");
  desk.set("paused", { at: T });
  expect(offBy(desk, env, () => [])).toBe("paused");
});
