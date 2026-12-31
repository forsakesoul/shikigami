// Runs on what other people wrote get their prompt and nothing else. All names and texts here are made up.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { spent } from "../src/ai-use.ts";
import { OTHERS } from "../src/confined-others.ts";
import { findAis, linking } from "../src/ai.ts";
import { signInLine } from "../src/codex-signin.ts";
import { oldAi, troubleSaid } from "../src/ai-old.ts";
import { chosen, confined, confinedArgs, ownHome, readRun, signInScript, whyNot } from "../src/confined.ts";
import { kindOf } from "../src/run-trouble.ts";
import { forgetShell, withShell } from "../src/shell-env.ts";
import { styleFor } from "../src/reply-style.ts";
import type { LarkMessage } from "../src/platforms/lark/chat.ts";
import { followups, note } from "../src/platforms/lark/followup.ts";
import { befriend, befriended } from "../src/platforms/lark/friends.ts";
import { facts, learn, start } from "../src/platforms/lark/know.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { draftState, type Target } from "../src/platforms/lark/oncall-policy.ts";
import { reasons } from "../src/platforms/lark/oncall-view.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { drafts } from "../src/platforms/oncall-douyin.ts";
import { wecomDrafts } from "../src/platforms/oncall-wecom.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const HELP = "--json --ephemeral --skip-git-repo-check --disable --no-subagents --web-search --output-schema";
const FEATURES = ["shell_tool stable true", "hooks stable true", "apps stable true", "a_new_tool stable true", "off_anyway stable false", "gone removed true", "system_proxy_fallback stable true"].map((l) => l.replaceAll(" ", "    ")).join("\n");
const KEPT = ["PATH", "HOME", "SHIKIGAMI_HOME", "OCS_HOME", "CODEX_HOME", "FAKE_CODEX", "CODEX_EXEC_SERVER_URL"], before = Object.fromEntries(KEPT.map((k) => [k, process.env[k]]));
let root: string, log: string, n = 0;
const id = () => "run-0000-" + ++n;
const says = (reply: string, how = "") => writeFileSync(join(log, "says"), how || ['{"type":"thread.started","thread_id":"thread-0001"}', JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: reply } }), '{"type":"turn.completed"}'].join("\n") + "\n");
/** What Codex was started with: its arguments, its environment and the text that came in. */
const started = () => readdirSync(log).filter((f) => f.endsWith(".args")).sort().map((f) => ({ args: readFileSync(join(log, f), "utf8").trimEnd().split("\n"), env: readFileSync(join(log, f.replace(".args", ".env")), "utf8"), prompt: readFileSync(join(log, f.replace(".args", ".in")), "utf8") }));
const over = async (run: string) => { for (let i = 0; i < 200; i++) { const r = confined("result", run); if (r.state !== "running") return r; await Bun.sleep(25); } throw Error("still running"); };
const allOver = async () => { for (let i = 0; i < 200 && readdirSync(join(root, "shiki", "oncall", "runs")).some((r) => !existsSync(join(root, "shiki", "oncall", "runs", r, "code"))); i++) await Bun.sleep(25); };

beforeEach(() => {
  root = tempDir("confined-"); log = join(root, "log");
  for (const d of ["bin", "log", "home/.codex", "home/.config/stop-slop-zh"]) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(log, "help"), HELP); writeFileSync(join(log, "features"), FEATURES);
  writeFileSync(join(root, "bin", "codex"), `#!/bin/sh
case "$1 $2" in "exec --help") cat "$FAKE_CODEX/help"; exit;; "features list") cat "$FAKE_CODEX/features"; exit;; "--version ") echo "codex-cli 0.165.0-alpha.1.2"; exit;; esac
n=$(printf %03d $(ls "$FAKE_CODEX" | grep -c args))-$$
env >"$FAKE_CODEX/$n.env"; cat >"$FAKE_CODEX/$n.in"; printf '%s\\n' "$@" >"$FAKE_CODEX/$n.args"
[ -e "$FAKE_CODEX/slow" ] && sleep 30
[ -e "$FAKE_CODEX/err" ] && { cat "$FAKE_CODEX/err" >&2; exit 1; }
cat "$FAKE_CODEX/says"
# ${root}
`);
  chmodSync(join(root, "bin", "codex"), 0o755);
  writeFileSync(join(root, "home/.codex/config.toml"), 'model = "chosen-model"\nmodel_reasoning_effort = "high"\nsandbox_mode = "danger-full-access"\napproval_policy = "never"\nnotify = ["x"]\n[mcp_servers.prod]\ncommand = "x"\n[features]\nhooks = true\n');
  writeFileSync(join(root, "home/.codex/AGENTS.md"), "my rules");
  writeFileSync(join(root, "home/.codex/auth.json"), '{"made":"up"}');
  Object.assign(process.env, { PATH: join(root, "bin") + delimiter + before.PATH, HOME: join(root, "home"), SHIKIGAMI_HOME: join(root, "shiki"), OCS_HOME: join(root, "ocs"), FAKE_CODEX: log, CODEX_EXEC_SERVER_URL: "http://elsewhere" });
  delete process.env.CODEX_HOME;
  says('{"reply":"ok"}');
});
afterEach(() => { for (const k of KEPT) if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; });

/** Every run that is started has to look like this, whoever starts it. */
function expectConfined(s: ReturnType<typeof started>[number], resumed = false) {
  const a = s.args.join(" ");
  expect(s.args[0]).toBe("exec");
  for (const x of ['sandbox_mode="read-only"', 'approval_policy="never"', "--web-search disabled", "project_doc_max_bytes=0", "skills.include_instructions=false", "--disable shell_tool", "--disable hooks", "--disable apps", "--disable a_new_tool"]) expect(a).toContain(x);
  if (!resumed) expect(a).toContain("--no-subagents");
  expect(a).not.toMatch(/danger|bypass|full-access|--add-dir|--enable/);
  expect(s.args.at(-1)).toBe("-"); // the text is no argument, which others on this Mac could read
  expect(s.env).toContain("CODEX_HOME=" + join(root, "shiki", "oncall", "codex") + "\n");
  expect(s.env).not.toContain("elsewhere");
  expect(s.env).toMatch(/\nPWD=.*\/empty\n/);
  expect(s.prompt).not.toContain("read the local");
}

test("only the model and the login are the user's; the rest of their settings stays out", async () => {
  const run = id();
  confined("spawn", "/", "--host", "codex", "--via", "headless", "--run-id", run, "--", "a text of somebody else");
  expect(await over(run)).toMatchObject({ id: run, state: "ended", code: 0, residual: false, reply: '{"reply":"ok"}', session: "thread-0001" });
  expectConfined(started()[0]!);
  expect(started()[0]!.args).toContain("--ephemeral");
  expect(started()[0]!.prompt).toBe("a text of somebody else");
  const own = join(root, "shiki", "oncall", "codex");
  expect(readFileSync(join(own, "config.toml"), "utf8")).toBe('model = "chosen-model"\nmodel_reasoning_effort = "high"\n');
  expect(existsSync(join(own, "AGENTS.md"))).toBeFalse();
  expect(lstatSync(join(own, "auth.json")).isSymbolicLink()).toBeTrue(); // renewed in one place
  expect(existsSync(join(root, "shiki", "oncall", "runs", run, "prompt"))).toBeFalse();
  expect(Bun.TOML.parse(chosen('profile="p"\nmodel="a"\n[profiles.p]\nmodel="b"\nmodel_provider="mine"\n[model_providers.mine]\nbase_url="http://x"\nquery_params={v="1"}\n[model_providers.other]\nbase_url="y"\n'))).toEqual({ model: "b", model_provider: "mine", model_providers: { mine: { base_url: "http://x", query_params: { v: "1" } } } });
});

test("the small model is named beside the user's settings, and only where it was asked for", async () => {
  const run = id();
  confined("spawn", "/", "--run-id", run, "--light", "--", "x");
  expect(await over(run)).toMatchObject({ state: "ended", light: true });
  expectConfined(started()[0]!);
  expect(started()[0]!.args.join(" ")).toContain('-m gpt-6.1-terra -c model_reasoning_effort="medium"');
  const other = id();
  confined("spawn", "/", "--run-id", other, "--", "--light");
  expect(await over(other)).not.toHaveProperty("light");
  expect(started().find((s) => s.prompt === "--light")!.args).not.toContain("-m");
});

test("a Codex that cannot be confined is not started, and there is no other way", async () => {
  expect(confinedArgs(HELP.replace("--web-search", ""), FEATURES)).toBeNull();
  expect(confinedArgs(HELP, "hooks    stable    true")).toBeNull();
  writeFileSync(join(log, "help"), "an old one");
  expect(() => confined("spawn", "/", "--run-id", id(), "--", "x")).toThrow(expect.objectContaining({ trouble: "old" }));
  writeFileSync(join(log, "help"), "");
  expect(() => confined("spawn", "/", "--run-id", id(), "--", "x")).toThrow(expect.objectContaining({ trouble: "old" }));
  expect(started()).toEqual([]);
});

test("one that is too old is named with its version and the least that would do, until another one is there", async () => {
  writeFileSync(join(log, "help"), HELP.replace("--no-subagents ", ""));
  expect(() => confined("spawn", "/", "--run-id", id(), "--", "x")).toThrow(expect.objectContaining({ trouble: "old" }));
  expect(oldAi()).toEqual({ id: "codex", version: "0.165.0-alpha.1.2", least: "0.179.0", lacks: ["--no-subagents"] });
  for (const l of ["zh", "en", "ja", "es"] as const) for (const part of ["Codex", "0.165.0-alpha.1.2", "0.179.0"]) expect(troubleSaid(l, "old")).toContain(part);
  // Another program in its place: nothing is known of that one yet.
  const bin = join(root, "bin", "codex");
  writeFileSync(bin, readFileSync(bin, "utf8") + "# new\n");
  expect(oldAi()).toBeUndefined();
  expect(troubleSaid("en", "old")).toBe(reasons.en.old);
  // One that does not answer need not be old.
  writeFileSync(join(log, "help"), "");
  expect(() => confined("spawn", "/", "--run-id", id(), "--", "x")).toThrow(expect.objectContaining({ trouble: "old" }));
  expect(oldAi()).toBeUndefined();
});

test("an answer after any use of a tool is not used", async () => {
  says("", ['{"type":"item.completed","item":{"type":"tool_call","tool":"exec"}}', '{"type":"item.completed","item":{"type":"agent_message","text":"hi"}}', '{"type":"turn.completed"}'].join("\n"));
  const run = id();
  confined("spawn", "/", "--run-id", run, "--", "x");
  const r = await over(run);
  expect(r).toMatchObject({ state: "failed", reply: "", trouble: "failed" });
  expect(draftState(r, run)).toBe("review");
});

test("why there is no answer, by its kind only", async () => {
  const kind = (message: string, err = "") => whyNot(readRun(JSON.stringify({ type: "turn.failed", error: { message } })), err);
  expect(kind("You’ve hit your usage limit. Upgrade or try again later.")).toBe("quota");
  expect(kind('{"status":401,"error":"x"}')).toBe("signin");
  expect(kind("The 'x' model is not supported when using Codex with a ChatGPT account.")).toBe("model");
  expect(kind("stream closed")).toBe("failed");
  writeFileSync(join(log, "err"), "Error: unknown configuration field `web_search`");
  const run = id();
  confined("spawn", "/", "--run-id", run, "--", "x");
  const r = await over(run);
  expect(r.trouble).toBe("old");
  expect(JSON.stringify(r)).not.toContain("web_search");
});

test("Codex counts a conversation from its beginning: only what an answer added is noted", async () => {
  const turn = (all: number, read: number, out: number) => says("", ['{"type":"thread.started","thread_id":"thread-0001"}', '{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}', JSON.stringify({ type: "turn.completed", usage: { input_tokens: all, cached_input_tokens: read, output_tokens: out } })].join("\n"));
  const runs = [id(), id(), id()];
  turn(1000, 0, 10);
  confined("spawn", "/", "--for", "reply", "--run-id", runs[0]!, "--keep", "--", "one"); await over(runs[0]!);
  turn(2100, 900, 25);
  confined("resume", runs[0]!, "--for", "reply", "--run-id", runs[1]!, "--", "two"); await over(runs[1]!);
  expect(spent(process.env).today).toEqual({ n: 2, tokens: 1010 + 215, unknown: 0, top: "reply" });
  says("ok"); // it does not say this time, so of the next one nobody knows what it added
  confined("resume", runs[1]!, "--for", "reply", "--run-id", runs[2]!, "--", "three"); await over(runs[2]!);
  turn(5000, 0, 50);
  const last = id();
  confined("resume", runs[2]!, "--for", "reply", "--run-id", last, "--", "four"); await over(last);
  expect(spent(process.env).today).toEqual({ n: 4, tokens: 1225, unknown: 2, top: "reply" });
});

test("a run is found again after a restart, can be stopped, and can be gone on with", async () => {
  const first = id(), second = id(), third = id();
  confined("spawn", "/", "--run-id", first, "--keep", "--", "one");
  await over(first);
  expect(started()[0]!.args).not.toContain("--ephemeral");
  // Another process knows it by its files alone.
  const other = Bun.spawnSync([process.execPath, "-e", 'console.log(JSON.stringify((await import("' + join(import.meta.dir, "../src/confined.ts") + '")).confined("result", "' + first + '")))'], { env: process.env as Record<string, string> });
  expect(JSON.parse(other.stdout.toString())).toMatchObject({ state: "ended", reply: '{"reply":"ok"}' });
  confined("resume", first, "--via", "headless", "--run-id", second, "--", "two");
  await over(second);
  expectConfined(started()[1]!, true);
  expect(started()[1]!.args.slice(0, 2)).toEqual(["exec", "resume"]);
  expect(started()[1]!.args.at(-2)).toBe("thread-0001");
  writeFileSync(join(log, "slow"), "");
  confined("spawn", "/", "--run-id", third, "--", "three");
  expect(confined("status", third).state).toBe("running");
  const pid = Number(readFileSync(join(root, "shiki/oncall/runs", third, "pid"), "utf8"));
  expect(confined("cancel", third)).toMatchObject({ state: "cancelled", cancel: 1 });
  // A busy machine takes a while to end it.
  const alive = () => { try { process.kill(-pid, 0); return true; } catch { return false; } };
  for (let i = 0; i < 50 && alive(); i++) await Bun.sleep(100);
  expect(alive()).toBe(false);
  expect(() => confined("status", "from-before-the-upgrade")).toThrow();
  expect(() => confined("status", "../../x-------")).toThrow();
});

const ME = "ou_me", lin: Target = { chat: "oc_lin", scope: "person", peer: "ou_lin", name: "Lin", since: Date.now() - 3_600_000 };
function desk(messages: LarkMessage[]): Desk {
  const api = new OncallApi(ME);
  Object.assign(api, { identity: () => ME, self: async () => [], read: async () => ({ messages, has_more: false }), membership: async () => {}, discover: async () => [], get: async () => ({}), send: async () => "om_sent" });
  const d = new Desk(api, join(root, "shiki", "oncall"));
  d.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: { oc_lin: lin }, excluded: [] });
  d.set("locale", "en");
  return d;
}
const line = (i: number, from: string, content: string, at = Date.now() - 60_000 * (20 - i), chat_id = "oc_lin") => ({ message_id: "om_" + i, chat_id, msg_type: "text", content, time: at, create_time: String(at), sender: { id: from, name: from.slice(3), sender_type: "user" } }) as unknown as LarkMessage;

test("every run that reads what others wrote is confined: chat drafts, a trial, follow-ups, what is learned, friends, Douyin, WeCom", async () => {
  const kinds: string[] = [], look = async (kind: string) => { await allOver(); const all = started(); expect(all.length).toBeGreaterThan(kinds.length); for (const s of all.slice(kinds.length)) { expectConfined(s, s.args[1] === "resume"); kinds.push(kind); } };
  // A chat, and going on in it.
  const messages = [line(1, "ou_lin", "Is the build out?")], d = desk(messages);
  says('{"reply":"It is out.","why":"","waiting":false}');
  await d.tick();
  await look("draft");
  await d.tick();
  messages.unshift(line(3, "ou_lin", "And the notes?"), line(2, ME, "It is out."));
  Object.assign(d.api, { send: async (_t: unknown, _m: unknown, _x: unknown, _k: unknown, guard: () => Promise<void>, mark: () => void) => { await guard(); mark(); return "om_2"; } });
  for (let i = 0; i < 4; i++) await d.tick().catch(() => {});
  // A trial.
  d.set("room:oc_lin", null); d.set("trial", true);
  await d.tick();
  await look("trial");
  // A follow-up.
  d.set("trial", false);
  const noon = new Date(Date.now() + 864e5).setHours(12, 0, 0, 0);
  note(d, { target: lin, time: "in 5 minutes", wish: "is it done" }, noon);
  await followups(d, d, noon + 6 * 60_000);
  await look("follow-up");
  // What is learned from chats.
  const T0 = Date.now() - 3_600_000, chat = [ME, "ou_owen", ME, "ou_owen", ME, "ou_owen"].map((w, i) => line(10 + i, w, "The login service is mine " + i, T0 + i * 60_000, "oc_a")).reverse();
  start(d);
  for (let i = 0; i < 2; i++) await learn(d, { chats: async () => [{ chat: "oc_a", name: "Login" }], read: async () => chat, agent: () => false }, Date.now());
  await look("learn");
  // A friend's chat.
  befriend(d, { key: "wechat:wxid_he", chat: "wxid_he", name: "He" }, true, Date.now());
  await befriended(d, { owner: "wxid_me", past: async () => Array.from({ length: 10 }, (_, i) => line(40 - i, i % 2 ? "wxid_he" : "wxid_me", "Fishing? " + i, Date.now() - 1000 * i, "wxid_he")), ours: () => false }, Date.now());
  await look("friend");
  // Comments: their drafts are all that an AI makes of them.
  const comments = Array.from({ length: 9 }, (_, i) => ({ id: "@" + i, uid: "u", from: "P" + i, text: "Where is this? " + i, title: "A walk", at: Date.now() - i * 60_000, state: "open" })), state = { comments, drafts: [], accounts: [] };
  drafts({ paused: () => false, state: () => state, change: (f: (s: unknown) => unknown) => f(state) } as never, d.agent, "en");
  await look("Douyin");
  const waits = { on: true, chats: [], drafts: [], items: [{ chat: "c", before: [], lines: [{ id: "1", at: 1, from: "P", text: "Is it out?" }], at: 1 }] };
  wecomDrafts({ now: () => Date.now(), paused: () => false, state: () => waits, change: (f: (s: unknown) => unknown) => f(waits) } as never, d.agent, "en");
  await look("WeCom");
  expect([...new Set(kinds)]).toEqual(["draft", "trial", "follow-up", "learn", "friend", "Douyin", "WeCom"]);
  expect(started().some((s) => s.prompt.startsWith("Only sum up"))).toBeFalse();
  expect(facts(d)).toEqual([]);
  d.db.close();
});
test("nothing under src/platforms hands a run to anything else", () => {
  const files = [...new Bun.Glob("**/*.ts").scanSync(join(import.meta.dir, "../src/platforms"))];
  for (const f of files) {
    const text = readFileSync(join(import.meta.dir, "../src/platforms", f), "utf8");
    expect([f, /invoke\(\s*"ocs"/.test(text)]).toEqual([f, false]);
    for (const m of text.matchAll(/"--host",\s*"codex"/g)) expect([f, /(?:\bagent|\bconfined)\(/.test(text.slice(Math.max(0, m.index - 260), m.index))]).toEqual([f, true]);
  }
});

test("Codex cannot run: the chat waits for the user, who is told why", async () => {
  writeFileSync(join(log, "help"), "an old one");
  const d = desk([line(1, "ou_lin", "Is the build out?")]);
  await d.tick();
  expect(d.rooms()[0]).toMatchObject({ status: "review", why: "old" });
  let told = "";
  d.set("notify", { from: 0, to: 0 }); // at any hour
  Object.assign(d.api, { get: async (...a: string[]) => { if (a.includes("--text")) told = a[a.indexOf("--text") + 1]!; return {}; } });
  await d.alerts();
  expect(told).toContain(troubleSaid("en", "old"));
  expect(told).toContain("Codex is too old (it is 0.165.0-alpha.1.2");
  d.db.close();
});

test("the owner's notes count for the language they are written in", () => {
  const file = join(root, "home/.config/stop-slop-zh/chat-style.md"), had = existsSync(file) ? readFileSync(file, "utf8") : undefined;
  try {
    writeFileSync(file, "- all lower case, no full stop at the end\n- never says sorry, says what is next\n");
    expect(styleFor("Is it out?")).toStartWith("Only for replies in English: How the owner writes");
    expect(styleFor("Is it out?")).toContain("lower case");
    // With Chinese in the chat both are told, each for its own language.
    expect(styleFor("发了吗")).toStartWith("Only for Chinese replies: ");
    expect(styleFor("发了吗")).toContain("Only for replies in English: ");
    writeFileSync(file, "- 句末不打标点\n");
    expect(styleFor("Is it out?")).toBe("");
    expect(styleFor("发了吗")).toContain("句末不打标点");
  } finally { if (had === undefined) rmSync(file, { force: true }); else writeFileSync(file, had); }
});

test("the owner's way of writing comes along for Chinese only, cut to a size", () => {
  const file = join(root, "home/.config/stop-slop-zh/chat-style.md");
  expect(styleFor("Is it out?")).toBe("");
  expect(styleFor("ビルドは出ましたか")).toBe("");
  expect(styleFor("发了吗")).toContain("像同事打字");
  writeFileSync(file, "常说：好嘞\n");
  expect(styleFor("发了吗")).toContain("好嘞");
  writeFileSync(file, "一行习惯\n".repeat(5000));
  expect(styleFor("发了吗").length).toBeLessThan(5500);
});

// The service is started by the system: what the user sets in their shell is not there.
const relay = 'model_provider = "relay"\n[model_providers.relay]\nbase_url = "http://127.0.0.1:9"\nenv_key = "MADE_UP_KEY"\nenv_http_headers = { "X-Team" = "MADE_UP_TEAM" }\n';
const shell = (body: string) => { writeFileSync(join(root, "bin", "sh-of-user"), "#!/bin/sh\necho started >>" + JSON.stringify(join(root, "shells")) + "\n" + body + "\n"); chmodSync(join(root, "bin", "sh-of-user"), 0o755); };
const shells = () => (existsSync(join(root, "shells")) ? readFileSync(join(root, "shells"), "utf8").split("\n").length - 1 : 0);
const PROXIES = ["HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "NO_PROXY"].flatMap((k) => [k, k.toLowerCase()]);
const service = async (fn: () => Promise<void>) => {
  const names = ["TERM", "SHELL", "MADE_UP_KEY", ...PROXIES], had = Object.fromEntries(names.map((k) => [k, process.env[k]]));
  for (const k of names) delete process.env[k];
  process.env.SHELL = join(root, "bin", "sh-of-user");
  forgetShell();
  try { await fn(); } finally { forgetShell(); for (const k of names) if (had[k] === undefined) delete process.env[k]; else process.env[k] = had[k]; }
};
const everything = (dir: string): string => (readdirSync(dir, { recursive: true }) as string[]).map((f) => { try { return readFileSync(join(dir, f), "utf8"); } catch { return ""; } }).join("\n");

test.skipIf(process.platform === "win32")("a key and a proxy that only the login shell knows reach Codex, and stay in memory", () => service(async () => {
  writeFileSync(join(root, "home/.codex/config.toml"), relay);
  shell('echo "Welcome back"; export MADE_UP_KEY="s3cret = x" MADE_UP_TEAM=blue MADE_UP_OTHER=mine https_proxy=http://127.0.0.1:7; shift 3; eval "$1"; echo bye');
  expect(findAis(process.env).find((x) => x.id === "codex")).toMatchObject({ ready: true });
  for (const n of [1, 2]) { const run = id(); confined("spawn", "/", "--run-id", run, "--", "x " + n); expect((await over(run)).state).toBe("ended"); }
  const s = started()[0]!;
  for (const x of ["MADE_UP_KEY=s3cret = x", "MADE_UP_TEAM=blue", "https_proxy=http://127.0.0.1:7"]) expect(s.env).toContain("\n" + x + "\n");
  expect(s.env).not.toContain("MADE_UP_OTHER"); // only what the settings name
  expect(s.args.join(" ")).not.toContain("s3cret");
  expect(everything(join(root, "shiki"))).not.toContain("s3cret");
  expect(process.env.MADE_UP_KEY).toBeUndefined();
}));

test.skipIf(process.platform === "win32")("a key that is nowhere: Codex is not started, and the variable is named", () => service(async () => {
  writeFileSync(join(root, "home/.codex/config.toml"), relay);
  shell('shift 3; eval "$1"');
  expect(findAis(process.env).find((x) => x.id === "codex")).toEqual({ id: "codex", name: "Codex", ready: false, why: "key", lacks: "MADE_UP_KEY" });
  expect(() => confined("spawn", "/", "--run-id", id(), "--", "x")).toThrow(expect.objectContaining({ trouble: "key" }));
  expect(started()).toEqual([]);
  // Put there meanwhile: found the next time, without a restart.
  shell('export MADE_UP_KEY=k; shift 3; eval "$1"');
  const run = id();
  confined("spawn", "/", "--run-id", run, "--", "x");
  expect((await over(run)).state).toBe("ended");
}));

test.skipIf(process.platform === "win32")("a shell that hangs or leaves something running is not waited for", () => service(async () => {
  for (const body of ["sleep 20", 'sleep 20 & export MADE_UP_KEY=k; shift 3; eval "$1"']) {
    shell(body); forgetShell();
    const at = Date.now();
    withShell(process.env, ["MADE_UP_KEY"], 700);
    expect(Date.now() - at).toBeLessThan(5_000);
  }
  const before = shells();
  withShell({ ...process.env, TERM: "xterm" }, ["MADE_UP_KEY"]); // started from a terminal
  expect(shells()).toBe(before);
  withShell(process.env, ["x; touch " + join(root, "no")]);
  expect(existsSync(join(root, "no"))).toBeFalse();
}), 20_000);

test.skipIf(process.platform === "win32")("a login in the keychain is told from none, and one made for Shikigami alone is kept", () => service(async () => {
  shell('shift 3; eval "$1"');
  rmSync(join(root, "home/.codex/auth.json"));
  const is = () => findAis(process.env).find((x) => x.id === "codex");
  const program = readFileSync(join(root, "bin", "codex"), "utf8"), status = (code: number) => writeFileSync(join(root, "bin", "codex"), program.replace('case "$1 $2" in', 'case "$1 $2" in "login status") exit ' + code + ';;'));
  status(1);
  expect(is()).toMatchObject({ ready: false, why: "signin" });
  writeFileSync(join(root, "bin", "codex"), program.replace('case "$1 $2" in', 'case "$1 $2" in "login status") echo "Error loading config.toml" >&2; exit 1;;'));
  expect(is()).toMatchObject({ ready: false, why: "failed", lacks: "Error loading config.toml" });
  writeFileSync(join(root, "bin", "codex"), program.replace('case "$1 $2" in', 'case "$1 $2" in "login status") echo "Not logged in" >&2; exit 1;;'));
  expect(is()).toMatchObject({ ready: false, why: "signin" });
  status(0);
  expect(is()).toMatchObject({ ready: false, why: "keychain" });
  const own = join(root, "shiki/oncall/codex"), script = signInScript("codex", true, process.env)!;
  expect(script).toContain("export CODEX_HOME='" + own + "'");
  expect(signInScript("codex", false, process.env)).not.toContain("CODEX_HOME");
  expect(signInScript("pi", false, process.env)).toBeNull();
  expect(existsSync(join(own, "auth.json"))).toBeFalse(); // no link that signing in would write through
  writeFileSync(join(own, "auth.json"), '{"made":"here"}');
  expect(is()).toMatchObject({ ready: true });
  const run = id();
  confined("spawn", "/", "--run-id", run, "--", "x");
  await over(run);
  expect(readFileSync(join(own, "auth.json"), "utf8")).toBe('{"made":"here"}');
}));

test("where files cannot be linked, Codex is signed in once more, and that login is never replaced", async () => {
  linking.able = false;
  try {
    const own = join(root, "shiki/oncall/codex/auth.json"), is = () => findAis(process.env).find((x) => x.id === "codex");
    expect(is()).toMatchObject({ ready: false, why: "keychain" });
    ownHome(process.env);
    expect(existsSync(own)).toBeFalse();
    writeFileSync(own, '{"made":"here"}');
    expect(is()).toMatchObject({ ready: true });
    ownHome(process.env);
    expect(readFileSync(own, "utf8")).toBe('{"made":"here"}');
  } finally { delete linking.able; }
  expect(signInLine("C:\\it's\\codex.exe", "C:\\a b")).toBe("$env:CODEX_HOME='C:\\a b'; & 'C:\\it''s\\codex.exe' login; Remove-Item Env:CODEX_HOME");
});

test("a key, a server out of reach and a sign-in are told apart", () => {
  for (const [said, is] of [["Missing environment variable: `MADE_UP_KEY`.", "key"], ["stream disconnected before completion: error sending request for url (https://x/responses)", "net"], ["tcp connect error: Connection refused (os error 61)", "net"],
    ["unsupported_country_region_territory", "net"], ["401 Unauthorized", "signin"], ["You've hit your usage limit", "quota"], ["something else", "failed"]] as const) expect(kindOf(said)).toBe(is);
});

test("for the anonymous count: a draft for somebody, or an AI that did not work, and nothing of either", async () => {
  mkdirSync(join(root, "shiki"), { recursive: true });
  writeFileSync(join(root, "shiki", "stats.json"), '{"on":true,"asked":2,"seen":1}');
  const dir = join(root, "shiki", "lately"), noted = () => (existsSync(dir) ? readdirSync(dir).sort() : []);
  const go = async (what: string) => { const run = id(); confined("spawn", "/", "--for", what, "--run-id", run, "--", "a text of somebody else"); return over(run); };
  await go("sort"); // no message to anybody
  says('{"reply":null,"why":"no answer needed"}'); await go("reply");
  expect(noted()).toEqual([]);
  says('{"reply":"At three"}'); await go("reply");
  expect(noted()).toEqual(["drafted"]);
  writeFileSync(join(log, "err"), "You hit your usage limit"); await go("sort");
  expect(noted()).toEqual(["ai", "drafted"]);
});

test("pictures go with the prompt as images, and the session gets no tool or folder for them", async () => {
  // A Codex without -i is not started for pictures.
  expect(confinedArgs(HELP, FEATURES, { pictures: ["/p/a.png"] })).toBeNull();
  const WITH = HELP + " -i, --image <FILE>...";
  const one = confinedArgs(WITH, FEATURES, { pictures: ["/p/a.png", "/p/b.jpg"] })!;
  expect(one.slice(one.indexOf("-i"), one.indexOf("-i") + 4)).toEqual(["-i", "/p/a.png", "-i", "/p/b.jpg"]);
  expect(one.at(-1)).toBe("-");
  const two = confinedArgs(WITH, FEATURES, { session: "thread-0001", pictures: ["/p/a.png"] })!;
  expect(two.slice(0, 2)).toEqual(["exec", "resume"]);
  expect(two.indexOf("/p/a.png")).toBeLessThan(two.indexOf("thread-0001"));
  expect(confinedArgs(WITH, FEATURES)!.some((a) => a === "-i")).toBeFalse();
  writeFileSync(join(log, "help"), WITH);
  const run = id();
  confined("spawn", "/", "--host", "codex", "--via", "headless", "--run-id", run, "--picture", "/p/a.png", "--picture", "/p/b.png", "--", "a text that names no file");
  expect(await over(run)).toMatchObject({ state: "ended", code: 0 });
  const s = started()[0]!;
  expectConfined(s);
  expect(s.args.filter((a) => a === "-i")).toHaveLength(2);
  expect(s.args).toContain("/p/a.png");
  expect(s.args.at(-1)).toBe("-");
  expect(s.prompt).toBe("a text that names no file");
});

test("Claude gets pictures in the stream of messages, with no tool; a run that saw them is a success", async () => {
  const bin = join(root, "bin", "claude"), pic = join(root, "a.png");
  writeFileSync(pic, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  writeFileSync(bin, '#!/bin/sh\ncase "$1" in --help) printf "%s\\n" "--safe-mode" "--strict-mcp-config" "--disable-slash-commands" "--no-session-persistence" "--no-chrome" "--tools <tools...>" "--output-format" "--input-format <format>"; exit;; esac\n');
  chmodSync(bin, 0o755);
  const ai = { id: "claude" } as const, plain = OTHERS.claude.ready(bin, process.env, ai)!;
  expect(plain.args).toEqual(["-p", "--safe-mode", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "--no-chrome", "--tools", "", "--output-format", "stream-json", "--verbose"]);
  expect(OTHERS.claude.body!("hi", ai)).toBe("hi");
  const withPic = OTHERS.claude.ready(bin, process.env, ai, [pic])!;
  expect(withPic.args).toContain("--tools");
  expect(withPic.args[withPic.args.indexOf("--tools") + 1]).toBe("");
  expect(withPic.args[withPic.args.indexOf("--input-format") + 1]).toBe("stream-json");
  expect(withPic.args.some((a) => a === "--add-dir" || a === "Read")).toBeFalse();
  const sent = JSON.parse(OTHERS.claude.body!("look", ai, [pic]));
  expect(sent.type).toBe("user");
  expect(sent.message.content[0]).toEqual({ type: "text", text: "look" });
  expect(sent.message.content[1].type).toBe("image");
  expect(sent.message.content[1].source).toEqual({ type: "base64", media_type: "image/png", data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64") });
  // It says itself what it was given: nothing is a success, any tool is not.
  const run = (tools: string[]) => OTHERS.claude.read([{ type: "system", subtype: "init", tools, mcp_servers: [] }, { type: "result", is_error: false, subtype: "success", result: '{"reply":"a red mug"}' }].map((x) => JSON.stringify(x)).join("\n") + "\n");
  expect(run([])).toMatchObject({ done: true, acted: false, reply: '{"reply":"a red mug"}' });
  for (const tools of [["Bash"], ["Read", "Bash"], ["Read"]]) expect(run(tools).acted).toBeTrue();
});
