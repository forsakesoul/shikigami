// What a session is about and does now, from the end of its transcript. All invented.
import { beforeEach, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { History, type Roots } from "../src/sessions/history.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ID = "12222222-2222-4222-8222-222222222222", REF = "claude-12222222", MIN = 60_000;
let at: Roots, file: string, clock: number, now: number;
const row = (o: object) => JSON.stringify({ parentUuid: null, isSidechain: false, timestamp: new Date(clock).toISOString(), cwd: "/work/ledger", entrypoint: "cli", ...o }) + "\n";
const user = (content: string, more: object = {}) => row({ type: "user", message: { role: "user", content }, origin: { kind: "human" }, ...more });
const reply = (text: string) => row({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });
const away = (content: string) => row({ type: "system", subtype: "away_summary", content });
const put = (...rows: string[]) => appendFileSync(file, rows.join(""));
const later = (min: number) => { clock += min * MIN; now = clock; };
const doing = () => new History(at).doing(REF, now);
beforeEach(() => {
  const root = tempDir("doing-");
  at = { claude: join(root, "claude"), codex: join(root, "codex"), db: join(root, "home", "sessions.sqlite") };
  mkdirSync(join(at.claude, "projects", "-work-ledger"), { recursive: true });
  file = join(at.claude, "projects", "-work-ledger", ID + ".jsonl");
  writeFileSync(file, "");
  now = clock = Date.now() - 86_400_000;
});

test("Claude Code's summary first, without its hint; then the status; then what the user typed", () => {
  put(user("对一下八月的账"), reply("好"));
  expect(doing()).toMatchObject({ id: ID, title: "对一下八月的账", text: "对一下八月的账", from: "prompt", stale: false });
  later(1);
  put(reply("还差三笔\n\n[ocs-status: needs-user] 等你确认那三笔"));
  expect(doing()).toMatchObject({ text: "等你确认那三笔", from: "status" });
  later(1);
  put(away("八月的账对完了，差三笔，\n下一步补单。 (turn off recaps in /config)"));
  expect(doing()).toMatchObject({ text: "八月的账对完了，差三笔， 下一步补单。", from: "summary", at: clock, last: clock - MIN });
});
test("an old summary is not what goes on now", () => {
  put(user("对账"), away("在对账"));
  later(3 * 24 * 60);
  put(reply("继续"));
  expect(doing()).toMatchObject({ text: "对账", from: "prompt", stale: false });
  put(user("改登录页"), reply("在改"));
  expect(doing()!.text).toBe("改登录页");
  later(1);
  put(reply("[ocs-status: blocked] 等构建"));
  expect(doing()).toMatchObject({ text: "等构建", from: "status" });
});
test("with nothing newer the old one is shown, marked with its time", () => {
  put(away("在对账"));
  const then = clock;
  later(120);
  put(reply("好"));
  expect(doing()).toMatchObject({ text: "在对账", from: "summary", at: then, stale: true });
});
test("a status that the user only quotes, a command, a notice and another session's words are not taken", () => {
  put(user("对账"), user("[ocs-status: done] <short reason>"), user("/compact"), user("<note>x"), user("[ocs wake] 干活"), user("别的会话说的", { origin: { kind: "peer" } }), user("https://example.com/a/b"));
  put(reply("最后一行写 `[ocs-status: done] 原因`"));
  expect(doing()).toMatchObject({ from: "prompt" });
  expect(["对账", "[ocs-status: done] <short reason>"]).toContain(doing()!.text);
});
test("a link is no title: the first sentence is, also after the link", () => {
  put(user("https://example.com/doc/1"), user("https://example.com/doc/2 看看这份方案"), JSON.stringify({ type: "ai-title", aiTitle: "https://example.com/doc/1" }) + "\n");
  const h = new History(at); h.glance(); h.read();
  expect(h.list()[0]!.title).toBe("看看这份方案");
  expect(doing()!.title).toBe("看看这份方案");
  h.tab(ID, "方案评审");
  expect(doing()!.title).toBe("方案评审");
});
test("a name given after the last reading counts at once", () => {
  put(user("对账"));
  const h = new History(at); h.glance(); h.read();
  put(JSON.stringify({ type: "custom-title", customTitle: "八月对账" }) + "\n");
  expect(doing()!.title).toBe("八月对账");
});
test("secrets and addresses are cut out", () => {
  put(user("用 password=abc123 登录 ann@example.com，看 https://example.com/x"));
  const d = doing()!;
  expect(d.title + d.text).not.toMatch(/abc123|ann@|example\.com/);
});
test("only the end is read, and again only when it grew, at most every 15 seconds", () => {
  put(user("很早的话"), reply("x".repeat(2 * 1024 * 1024)), user("现在的话"));
  const h = new History(at);
  expect(h.doing(REF, now)!.text).toBe("现在的话");
  put(user("再后来的话"));
  expect(h.doing(REF, now + 5_000)!.text).toBe("现在的话");
  expect(h.doing(REF, now + 16_000)!.text).toBe("再后来的话");
});
test("what was typed before a lot of output is found, and stays while the output goes on", () => {
  put(user("导出全年的账"), reply("x".repeat(3 * 1024 * 1024)));
  const h = new History(at);
  expect(h.doing(REF, now)!.text).toBe("导出全年的账");
  put(reply("y".repeat(2 * 1024 * 1024)));
  expect(h.doing(REF, now + 20_000)!.text).toBe("导出全年的账");
  // A row that is still being written is read once it is whole.
  const next = user("改导出格式");
  put(next.slice(0, 60));
  h.doing(REF, now + 40_000);
  put(next.slice(60));
  expect(h.doing(REF, now + 60_000)!.text).toBe("改导出格式");
});
test("no such session, and a word that is no address", () => {
  expect(new History(at).doing("claude-99999999")).toBeUndefined();
  expect(new History(at).doing("someone")).toBeUndefined();
});
test("Codex: the last status or what the user typed", () => {
  const dir = join(at.codex, "sessions", "2026"), id = "32222222-2222-4222-8222-222222222222";
  mkdirSync(dir, { recursive: true });
  const say = (role: string, text: string) => JSON.stringify({ timestamp: new Date(clock).toISOString(), type: "response_item", payload: { type: "message", role, content: [{ type: "input_text", text }] } }) + "\n";
  writeFileSync(join(dir, "rollout-2026-12-01T00-00-00-" + id + ".jsonl"), say("user", "# AGENTS.md x") + say("user", "查导出接口") + say("assistant", "在查"));
  expect(new History(at).doing("codex-32222222", now)).toMatchObject({ text: "查导出接口", from: "prompt" });
});

const denial = (kind = "automode-blocked") => row({ type: "user", toolDenialKind: kind, toolUseResult: "Error: denied", message: { role: "user", content: [{ type: "tool_result", is_error: true, content: "denied" }] } });
const went = () => row({ type: "user", toolUseResult: { stdout: "" }, message: { role: "user", content: [{ type: "tool_result", content: "ok" }] } });
const blocked = () => new History(at).blocked(ID, now);
test("a session that Claude Code's check stopped waits for the user, with its own words, until they type", () => {
  put(user("跑一次对账"), denial());
  expect(blocked()).toBeUndefined(); // it has not said what it wants
  put(reply("想在测试环境跑一次，可以撤掉。\n\n[ocs-status: needs-user] 等你同意"));
  expect(blocked()).toEqual({ text: "想在测试环境跑一次，可以撤掉。", at: clock });
  put(user("好"));
  expect(blocked()).toBeUndefined();
});
test("one that found another way, is done, or was refused by the user does not wait", () => {
  put(user("跑一次对账"), denial(), went(), went(), went(), went(), reply("换了个办法，好了"));
  expect(blocked()).toBeUndefined();
  put(denial(), reply("不做也行\n\n[ocs-status: done] 好了"));
  expect(blocked()).toBeUndefined();
  put(user("再来"), denial("user-rejected"), reply("那我停下"));
  expect(blocked()).toBeUndefined();
});
test("steps that failed or ran beside it do not count as another way, and done stays done", () => {
  const failed = () => row({ type: "user", toolUseResult: "Error", message: { role: "user", content: [{ type: "tool_result", is_error: true, content: "no" }] } });
  const beside = () => row({ type: "user", isSidechain: true, toolUseResult: {}, message: { role: "user", content: [{ type: "tool_result", content: "ok" }] } });
  put(user("跑一次对账"), denial(), failed(), failed(), failed(), beside(), beside(), reply("做不了，要你说一句"));
  expect(blocked()?.text).toBe("做不了，要你说一句");
  put(reply("[ocs-status: done] 不用了"), reply("补一句说明"));
  expect(blocked()).toBeUndefined();
});
test("a session that ended its turn with needs-user waits, until the user types; a turn that goes on does not", () => {
  const awaits = () => new History(at).awaits(ID, now);
  put(user("分页怎么做"), reply("两种都行。\n\n[ocs-status: needs-user] 选按页还是按游标"));
  expect(awaits()).toEqual({ text: "选按页还是按游标", at: clock });
  later(1); put(user("按游标"));
  expect(awaits()).toBeUndefined();
  put(reply("[ocs-status: blocked] 等测试环境"));
  expect(awaits()).toBeUndefined();
  put(reply("[ocs-status: needs-user] 选一个名字")); later(1); put(reply("我先接着改"));
  expect(awaits()).toBeUndefined();
});
