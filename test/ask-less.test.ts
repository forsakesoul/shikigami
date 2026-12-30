// What a session can find out itself does not go to the user. All names and matters here are made up.
import { mkdirSync, readFileSync, statSync, utimesSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { stopsInTabs } from "../src/sessions/asked.ts";
import { backText, handBack, kindOf, lacksWork, workWords } from "../src/platforms/lark/ask-less.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { marks } from "../src/platforms/lark/oncall-ask.ts";
import { oncall } from "../src/platforms/lark/oncall-cli.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const S = "claude-atlas", T0 = Date.parse("2026-12-30T03:00:00Z"), MIN = 60_000;
let desk: Desk;
beforeEach(() => { desk = new Desk(new OncallApi("ou_me"), tempDir("ask-less-")); });
afterEach(() => desk.db.close());

test("a fact, a choice that can be taken back, and what only the user can give", () => {
  for (const t of ["登录接口在哪个仓库？", "这个字段是什么意思？", "支付模块谁负责？", "这个分支是不是已经过期了？", "Where is the login handler?", "Who owns the billing module?", "Why does the build fail?", "この関数はどこですか？", "¿Dónde está el módulo de facturas?"]) expect([t, kindOf(t)]).toEqual([t, "fact"]);
  for (const t of ["按钮用蓝色还是绿色？", "变量叫什么名字好？", "要不要加一个单元测试？", "Should I name it Atlas or Nova?", "Which approach is better?", "ボタンは青、それとも緑？", "¿Qué nombre uso?"]) expect([t, kindOf(t)]).toEqual([t, "choice"]);
  for (const t of ["要不要发到生产？", "旧表在哪里删掉？", "Should I delete the old rows or keep them?", "Which key should I revoke?", "要不要重启测试环境的服务？", "你明天有空参加评审吗？", "你更喜欢哪种？", "Do you want blue or green?", "这次要花钱买额度，还是等下个月？", "¿Borro la tabla o la dejo?", "本番に公開しますか、それとも待ちますか？", "Which customers should get the mail?"]) expect([t, kindOf(t)]).toEqual([t, "user"]);
  for (const t of ["把首页改成两栏", "Move the header"]) expect([t, kindOf(t)]).toEqual([t, "unclear"]);
});

test("handed back once; the same matter in other words goes through, and nothing is stuck", () => {
  expect(handBack(desk, S, "登录接口在哪个仓库？", T0)).toBe("fact");
  expect(handBack(desk, S, "登录接口在哪个仓库？", T0 + MIN)).toBeUndefined();
  expect(handBack(desk, S, "登录接口到底在哪个仓库里？", T0 + 60 * MIN)).toBeUndefined();
  expect(handBack(desk, S, "支付模块谁负责？", T0 + 60 * MIN)).toBe("fact"); // another matter
  expect(handBack(desk, "claude-nova", "登录接口在哪个仓库？", T0 + MIN)).toBe("fact"); // another session
  expect(handBack(desk, S, "登录接口在哪个仓库？", T0 + 25 * 60 * MIN)).toBe("fact"); // a day later
  for (const t of ["要不要发到生产？", "把首页改成两栏"]) expect(handBack(desk, "claude-x", t, T0)).toBeUndefined();
});

test("what was looked up and what is advised have to be there, and the user sees both", () => {
  expect(lacksWork("the code and the log, nothing", "take the blue one")).toBeUndefined();
  expect(lacksWork(undefined, undefined, [{ address: "claude-nova", title: "Billing" }])).toMatch(/--checked .* and --advise .*claude-nova/s);
  expect(lacksWork("the code and the log", " ")).not.toContain("--checked");
  expect(lacksWork("no", "take the blue one")).toContain("--checked");
  expect(backText("fact")).toContain("run the same command again");
  for (const l of ["zh", "en", "ja", "es"] as const) expect(marks({ checked: "the log", advise: "blue" }, l)).toEqual([workWords[l].checked + "the log", workWords[l].advise + "blue"]);
});

test("how often a session stops for the user in its tab is counted, without a word of it", async () => {
  const home = tempDir("asked-"), dir = join(home, "claude", "projects", "-made-up"), at = { claude: join(home, "claude"), codex: join(home, "codex"), db: join(home, "s", "sessions.sqlite") };
  mkdirSync(dir, { recursive: true });
  let n = 0;
  const line = (o: object, time: string) => JSON.stringify({ ...o, uuid: "u" + ++n, timestamp: time }) + "\n";
  const step = (id: string, time: string, name = "AskUserQuestion", input: object = { questions: [{ question: "a private matter" }] }, more: object = {}) => line({ type: "assistant", message: { content: [{ type: "tool_use", id: "toolu_" + id, name, input }] }, ...more }, time);
  const ends = (state: string, time: string) => line({ type: "assistant", message: { content: [{ type: "text", text: "Blue or green?\n[ocs-status: " + state + "] a private matter" }] } }, time);
  const typed = (time: string, by = "human") => line({ type: "user", origin: { kind: by }, message: { content: "blue" } }, time);
  const D29 = "2026-12-29T01:00:00.000Z", D30 = "2026-12-30T01:00:00.000Z", again = step("2", D30);
  const a = join(dir, "a.jsonl");
  writeFileSync(a, step("1", D29) + again + step("3", D30, "Bash", { command: "grep AskUserQuestion(" }) + step("4", D30, undefined, undefined, { isSidechain: true }) + step("5", D30, "REPL", { code: "await tools.AskUserQuestion({})" }));
  writeFileSync(join(dir, "b.jsonl"), again); // the same conversation, continued in another file
  const now = T0 + 12 * 3_600_000, count = async (from = "2026-12-29") => (await stopsInTabs(Date.parse(from + "T00:00:00Z"), at, now)).length;
  for (const f of ["a.jsonl", "b.jsonl"]) utimesSync(join(dir, f), now / 1000, now / 1000);
  expect([await count(), await count("2026-12-30")]).toEqual([3, 2]);
  // The end of a turn: said again after another session wrote, it is the same wait. After the user typed, it is a new one.
  appendFileSync(a, ends("needs-user", D30) + typed(D30, "peer") + ends("needs-user", D30));
  expect(await count()).toBe(4);
  appendFileSync(a, ends("needs-user", D30) + ends("done", D30));
  expect(await count()).toBe(4);
  appendFileSync(a, typed(D30) + ends("needs-user", D30));
  expect(await count()).toBe(5);
  const kept = join(home, "s", "stops-in-tabs.json");
  expect(readFileSync(kept, "utf8")).not.toContain("private");
  if (process.platform !== "win32") expect(statSync(kept).mode & 0o077).toBe(0);
  expect(await stopsInTabs(0, { ...at, claude: join(home, "none") }, now)).toEqual([]);
});

test("the command hands back once, and lets through what only the user can give", async () => {
  const old = process.env.SHIKIGAMI_HOME, dir = tempDir("ask-less-home-");
  process.env.SHIKIGAMI_HOME = dir;
  const here = new Desk(new OncallApi("ou_me"), join(dir, "oncall"));
  here.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] });
  here.db.close();
  const lock = new Database(join(dir, "oncall", "service.sqlite"));
  lock.exec("begin exclusive"); // a service that seems to run
  const run = (...args: string[]) => oncall(["ask", "--user", ...args], undefined, () => S), work = ["--checked", "the code and the log, nothing there", "--advise", "take the blue one"];
  const asks = () => { const d = new Database(join(dir, "oncall", "desk.sqlite"), { readonly: true }); try { return (d.query("select v from local where k like 'ask:%'").all() as { v: string }[]).map((x) => JSON.parse(x.v)); } finally { d.close(); } };
  try {
    await expect(run("Release v2 to production")).rejects.toThrow("--checked");
    await expect(run(...work, "Where is the login handler?")).rejects.toThrow("can be found out");
    expect(asks()).toEqual([]);
    await run(...work, "Where is the login handler?");
    expect(asks()).toMatchObject([{ checked: work[1], advise: work[3] }]);
    await run("--blocked", "Where is the login handler of the other team?");
    await run("--final", "the rows are gone", "--no-other-way", "no room for a copy", "Delete the old rows");
    expect(asks().length).toBeGreaterThan(1);
  } finally { lock.exec("rollback"); lock.close(); if (old === undefined) delete process.env.SHIKIGAMI_HOME; else process.env.SHIKIGAMI_HOME = old; }
});

test("a direct message in Lark that asks for something needs a reason too", async () => {
  const home = tempDir("ask-less-lark-"), log = join(home, "calls"), bin = join(home, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "lark-cli"), "#!/bin/sh\necho \"$@\" >> '" + log + "'\necho '{\"ok\":false,\"error\":{\"type\":\"x\",\"message\":\"made up\"}}'\nexit 1\n", { mode: 0o755 });
  const send = async (text: string, ...flags: string[]) => {
    writeFileSync(log, "");
    const p = Bun.spawn([process.execPath, join(import.meta.dir, "..", "src", "cli.ts"), "lark", "send", "--to", "claude-aaaa0001", ...flags, "--", "--user-id", "ou_zhou000001", "--text", text], { env: { ...process.env, PATH: bin + ":" + process.env.PATH, HOME: home, SHIKIGAMI_HOME: home, OCS_HOME: join(home, "ocs"), SHIKIGAMI_NO_UPDATE_CHECK: "1", LANG: "en_US.UTF-8" }, stdout: "pipe", stderr: "pipe" });
    const err = await new Response(p.stderr).text();
    await p.exited;
    return { err, tried: readFileSync(log, "utf8").includes("+messages-send") };
  };
  const text = "Could you send me the report?";
  const no = await send(text);
  expect(no.err).toContain("--need");
  expect(no.tried).toBe(false);
  expect((await send(text, "--need", "not in the shared folder; Zhou wrote it")).tried).toBe(true);
  expect((await send("Which of the two fails?")).tried).toBe(true);
}, 60_000);
