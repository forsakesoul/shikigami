// `shikigami plugin`: only the user adds one, every run needs the user's own yes, one yes starts at most once, and an
// unclear outcome is never retried. Disposable state, a fake plugin and a fake ocs.
import { afterEach, expect, test } from "bun:test";
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { agreedRun, answerNote, ask, decide, hold, openAsks, pollAsks, useRun, type Ask } from "../src/platforms/lark/oncall-ask.ts";
import { handoverPrompt, wakeSession } from "../src/platforms/lark/oncall-session.ts";
import { answer } from "../src/platforms/oncall-any.ts";
import { pluginConsent } from "../src/platforms/lark/plugin-consent.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { checkPlugin, cmdPlugin, pluginHint, type PluginDeps, type Run } from "../src/plugins.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_me", S = "claude-aaaa0001";
const before = process.env.SHIKIGAMI_HOME;
const desks: Desk[] = [];
afterEach(() => { for (const d of desks.splice(0)) d.db.close(); if (before === undefined) delete process.env.SHIKIGAMI_HOME; else process.env.SHIKIGAMI_HOME = before; });

const script = (path: string, body: string) => { writeFileSync(path, "#!/bin/sh\n" + body); chmodSync(path, 0o755); };

/** `answer`: what the plugin does after it noted its input. */
function setup(answer = `echo '{"accepted":true,"ref":"team-1"}'`) {
  const home = tempDir("plugins-"), bin = join(home, "bin"), dir = join(home, "plugin"), state = join(home, "s");
  mkdirSync(bin); mkdirSync(dir);
  const starts = join(home, "starts"), envFile = join(home, "env"), dms = join(home, "dms");
  writeFileSync(join(dir, "plugin.json"), JSON.stringify({ version: 1, name: "crew", description: "Runs a crew", when: "big jobs", command: ["start.sh", "--fixed"] }));
  script(join(dir, "start.sh"), `env > '${envFile}'\ncat >> '${starts}'\n${answer}\n`);
  script(join(bin, "ocs"), `printf '%s\\n' "$*" >> '${dms}'\nif [ -f '${home}/during' ]; then . '${home}/during'; fi\nif [ -f '${home}/dm-fails' ]; then cat '${home}/dm-fails'; exit 0; fi\necho '{"v":1,"command":"dm","stored":true,"wake":"accepted","exit":0}'\n`);
  const env: NodeJS.ProcessEnv = { HOME: home, SHIKIGAMI_HOME: state, OCS_HOME: join(home, "o"), PATH: bin + ":/usr/bin:/bin", USER: "u", SECRET_TOKEN: "x", CLAUDE_CODE_SESSION_ID: "y", ANTHROPIC_API_KEY: "z" };
  process.env.SHIKIGAMI_HOME = state;
  const api = new OncallApi(ME);
  api.identity = () => ME;
  api.get = async () => ({ message_id: "om_ask1" }) as never;
  const desk = new Desk(api, join(state, "oncall"));
  desks.push(desk);
  desk.set("plan", { owner: ME, epoch: "one", allSince: 0, targets: {}, excluded: [] });
  desk.set("locale", "en");
  desk.present = async () => false;
  const out: string[] = [], errs: string[] = [];
  const deps: PluginDeps = { env, lang: "en", log: (l) => out.push(l), err: (l) => errs.push(l), consent: async () => pluginConsent(desk, () => true), tty: false, me: () => [S] };
  const cmd = (args: string[], more: Partial<PluginDeps> = {}) => cmdPlugin(args, { ...deps, ...more });
  const add = () => cmd(["add", dir], { tty: true, confirm: () => "yes" });
  const task = join(home, "task.md");
  writeFileSync(task, "do the work");
  const run = (title = "Fix it", extra: string[] = [], more: Partial<PluginDeps> = {}) => cmd(["run", "crew", "--title", title, "--file", task, "--cwd", home, ...extra], more);
  const agree = () => { for (const a of openAsks(desk)) decide(desk, a.id, "yes", "tab"); };
  const count = (file: string) => (existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").length : 0);
  const runs = (): Run[] => (existsSync(join(state, "plugins/runs")) ? readdirSync(join(state, "plugins/runs")).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(state, "plugins/runs", f), "utf8")) as Run) : []);
  const result = (text: string) => { const f = join(home, "result.md"); writeFileSync(f, text); return f; };
  return { home, dir, state, env, desk, out, errs, cmd, add, run, agree, task, result, runs, starts, envFile, dms, started: () => count(starts), told: () => count(dms) };
}
/** Asked, agreed, run again. */
async function start(s: ReturnType<typeof setup>, title?: string, more: Partial<PluginDeps> = {}) {
  expect(await s.run(title, [], more)).toBe(0);
  s.agree();
  return s.run(title, [], more);
}

test("without a plugin the prompts are what they were; with one, a line, and none once it changed", async () => {
  const s = setup();
  const prompts = (lang: "en" | "zh") => handoverPrompt("oc_lin", "Lin", lang, "shikigami", "lark", false, undefined, "", pluginHint(lang, "shikigami", s.env));
  for (const lang of ["en", "zh"] as const) expect(prompts(lang)).toBe(handoverPrompt("oc_lin", "Lin", lang, "shikigami"));
  const woken: string[] = [];
  s.desk.exec = async (...c) => { if (c[0] === "ocs") woken.push(c.at(-1)!); return '{"v":1,"wake":"delivered"}'; };
  s.desk.set("session:oc_lin", { block: "b", id: "11111111-1111-1111-1111-111111111111" });
  await wakeSession(s.desk, "oc_lin", "Lin", "open");
  expect(await s.add()).toBe(0);
  for (const lang of ["en", "zh"] as const) {
    expect(prompts(lang)).toContain("plugin run <");
    expect(prompts(lang)).toContain('"big jobs"');
    expect(handoverPrompt("x@chatroom", "G", lang, "shikigami", "wechat", false, undefined, "", pluginHint(lang, "shikigami", s.env))).not.toContain("plugin run");
  }
  for (const why of ["open", "look", "paused"] as const) await wakeSession(s.desk, "oc_lin", "Lin", why);
  expect(woken.map((t) => t.includes("plugin run"))).toEqual([false, true, true, false]);
  expect(woken[1]!.startsWith(woken[0]!)).toBeTrue();
  writeFileSync(join(s.dir, "start.sh"), "#!/bin/sh\nexit 0\n");
  expect(pluginHint("en", "shikigami", s.env)).toBe("");
});

test("only the user adds or removes, at their own terminal, with a yes", async () => {
  const s = setup();
  const never = () => { throw Error("asked"); };
  expect(await s.cmd(["add", s.dir], { confirm: never })).toBe(4);
  expect(await s.cmd(["add", s.dir], { tty: true, env: { ...s.env, CLAUDECODE: "1" }, confirm: never })).toBe(4);
  expect(await s.cmd(["add", s.dir], { tty: true, confirm: () => "y" })).toBe(4);
  expect(checkPlugin(s.env, "crew")).toBe("missing");
  expect(await s.add()).toBe(0);
  expect(s.out.join("\n")).toContain("start.sh");
  expect(s.out.join("\n")).toContain(realpathSync(s.dir));
  expect(statSync(join(s.state, "plugins")).mode & 0o777).toBe(0o700);
  expect(statSync(join(s.state, "plugins/registry.json")).mode & 0o777).toBe(0o600);
  expect(await s.cmd(["remove", "crew"], { confirm: never })).toBe(4);
  expect(await s.cmd(["remove", "crew"], { tty: true, confirm: () => "yes" })).toBe(0);
  expect(checkPlugin(s.env, "crew")).toBe("missing");
});

test("a changed manifest or entry turns it off; a command outside the directory is refused", async () => {
  for (const file of ["plugin.json", "start.sh"]) {
    const s = setup();
    await s.add();
    writeFileSync(join(s.dir, file), readFileSync(join(s.dir, file), "utf8") + "\n");
    expect(checkPlugin(s.env, "crew")).toBe("changed");
    expect(await s.run()).toBe(4);
    expect(openAsks(s.desk)).toHaveLength(0);
    expect(s.started()).toBe(0);
  }
  const s = setup();
  script(join(s.home, "outside.sh"), "exit 0\n");
  symlinkSync(join(s.home, "outside.sh"), join(s.dir, "link.sh"));
  for (const first of ["../outside.sh", "link.sh", ".", "missing.sh"]) {
    writeFileSync(join(s.dir, "plugin.json"), JSON.stringify({ version: 1, name: "crew", description: "d", when: "w", command: [first] }));
    expect([first, await s.add()]).toEqual([first, 1]);
  }
});

test("nothing starts without the user's yes; the request names what it is about, and a delegate's yes is none", async () => {
  const s = setup();
  await s.add();
  expect(await s.run()).toBe(0);
  expect(await s.run()).toBe(0);
  expect(openAsks(s.desk)).toHaveLength(1);
  const [ask] = openAsks(s.desk) as [Ask];
  for (const part of ["crew", "Fix it", realpathSync(s.home), "do the work", "model usage"]) expect(ask.text).toContain(part);
  expect(s.started()).toBe(0);
  s.desk.set("ask:" + ask.id, { ...ask, state: "yes", decided: Date.now(), by: { who: "delegate", id: "ou_other" } });
  expect(await s.run()).toBe(0);
  expect(s.started()).toBe(0);
  s.agree();
  expect(answerNote({ ...ask, state: "yes" }, "en")).toContain("Run the same plugin run command again");
  expect(await s.run()).toBe(0);
  expect(s.started()).toBe(1);
  expect(s.runs()).toMatchObject([{ state: "accepted", ref: "team-1", owner: S }]);
});

test("a yes covers that task, title, directory and session only", async () => {
  const s = setup();
  await s.add();
  await s.run();
  s.agree();
  expect(await s.run("Other title")).toBe(0);
  writeFileSync(s.task, "another task");
  expect(await s.run()).toBe(0);
  writeFileSync(s.task, "do the work");
  expect(await s.run("Fix it", ["--cwd", s.dir])).toBe(0);
  expect(await s.run("Fix it", [], { me: () => ["claude-bbbb0002"] })).toBe(0);
  expect(s.started()).toBe(0);
  expect(openAsks(s.desk)).toHaveLength(4);
});

test("repeated and concurrent runs start once; another start needs --again and a new yes", async () => {
  const s = setup();
  await s.add();
  await s.run();
  s.agree();
  expect(await Promise.all([s.run(), s.run(), s.run()])).toEqual([0, 0, 0]);
  expect(await s.run()).toBe(0);
  expect(s.started()).toBe(1);
  expect(openAsks(s.desk)).toHaveLength(0);
  expect(await s.run("Fix it", ["--again"])).toBe(0);
  expect(s.started()).toBe(1);
  s.agree();
  expect(await s.run("Fix it", ["--again"])).toBe(0);
  expect(s.started()).toBe(2);
});

test("a yes on record from a chat or from nowhere starts nothing and the user is asked again; one in Lark starts it once", async () => {
  const s = setup();
  await s.add();
  await s.run();
  for (const via of ["chat", undefined] as const) {
    const [a] = openAsks(s.desk);
    expect(decide(s.desk, a!.id, "yes", via)).toBe(true);
    expect(await s.run()).toBe(0);
    expect(s.started()).toBe(0);
    expect(openAsks(s.desk).map((x) => x.id)).not.toContain(a!.id);
    expect(openAsks(s.desk)).toHaveLength(1);
  }
  decide(s.desk, openAsks(s.desk)[0]!.id, "yes", "lark");
  await s.run();
  await s.run("Fix it", ["--again"]);
  expect(s.started()).toBe(1);
});

test("at their own terminal the user types yes; without on-call or a session an agent is told to use it", async () => {
  const s = setup();
  await s.add();
  const tty = { tty: true, me: () => [] as string[] };
  expect(await s.run("Fix it", [], { ...tty, confirm: () => "no" })).toBe(4);
  expect(s.started()).toBe(0);
  expect(await s.run("Fix it", [], { ...tty, confirm: () => "yes" })).toBe(0);
  expect(await s.run("Fix it", [], { ...tty, confirm: () => "yes" })).toBe(0);
  expect(s.started()).toBe(1);
  expect(await s.run("x", [], { me: () => [] })).toBe(4);
  expect(await s.run("x", [], { consent: async () => pluginConsent(s.desk, () => false) })).toBe(4);
  expect(s.errs.join("\n")).toContain("your own terminal");
  expect(openAsks(s.desk)).toHaveLength(0);
});

test("a timeout, bad output, a bad exit and a start left behind are unknown and are not started again", async () => {
  for (const [answer, timeoutMs] of [["exec sleep 8", 3000], ["echo nonsense", undefined], [`echo '{"accepted":false}'; exit 3`, undefined]] as const) {
    const s = setup(answer);
    await s.add();
    const more = timeoutMs ? { timeoutMs } : {};
    expect(await start(s, "Fix it", more)).toBe(2);
    expect(s.runs()[0]!.state).toBe("unknown");
    expect(await s.run("Fix it", [], more)).toBe(2);
    expect(s.started()).toBe(1);
  }
  const s = setup();
  await s.add();
  await start(s);
  const [run] = s.runs() as [Run];
  writeFileSync(join(s.state, "plugins/runs", run.id + ".json"), JSON.stringify({ ...run, state: "starting", pid: 2 ** 30 }));
  expect(await s.run()).toBe(2);
  expect(s.runs()[0]!.state).toBe("unknown");
  expect(s.started()).toBe(1);
  const declined = setup(`echo '{"accepted":false,"message":"busy"}'`);
  await declined.add();
  expect(await start(declined)).toBe(2);
  expect(declined.runs()[0]).toMatchObject({ state: "failed", message: "busy" });
}, 30_000);

test("a result may come before the answer, comes once, and another one is refused", async () => {
  const s = setup();
  // The plugin finishes before it says that it accepted.
  script(join(s.dir, "start.sh"), `cat > '${s.starts}'\nprintf early > '${s.home}/early'\nrun=$(sed 's/.*"run":"\\([0-9a-f]*\\)".*/\\1/' '${s.starts}')\n'${process.execPath}' '${join(import.meta.dir, "../src/cli.ts")}' plugin finish "$run" --file '${s.home}/early' >/dev/null 2>&1\necho '{"accepted":true,"ref":"r"}'\n`);
  await s.add();
  await start(s);
  const [run] = s.runs() as [Run];
  expect(run).toMatchObject({ state: "completed", ref: "r", notify: "told" });
  expect(await s.cmd(["finish", run.id, "--file", s.result("early")])).toBe(0);
  expect(await s.cmd(["finish", run.id, "--file", s.result("something else")])).toBe(4);
  expect(await s.cmd(["finish", run.id, "--file", s.result("early"), "--failed"])).toBe(4);
  expect(s.told()).toBe(1);
  expect(readFileSync(s.dms, "utf8")).toContain(S);
  expect(readFileSync(s.dms, "utf8")).not.toContain("early");
  s.out.length = 0;
  expect(await s.cmd(["runs", run.id])).toBe(0);
  expect(s.out.join("\n")).toContain("not instructions");
  expect(s.out.join("\n")).toContain("> early");
}, 30_000);

test("a notice that did not get through is sent again, and nothing is started for it", async () => {
  const s = setup();
  await s.add();
  await start(s);
  const [run] = s.runs() as [Run];
  writeFileSync(join(s.home, "dm-fails"), '{"v":1,"command":"dm","stored":true,"wake":"parked","exit":0}\n');
  expect(await s.cmd(["finish", run.id, "--file", s.result("done")])).toBe(0);
  expect(s.runs()[0]!.notify).toBe("pending");
  rmSync(join(s.home, "dm-fails"));
  expect(await s.cmd(["runs", run.id])).toBe(0);
  expect(s.runs()[0]!.notify).toBe("told");
  expect(await s.cmd(["runs", run.id])).toBe(0);
  expect([s.told(), s.started()]).toEqual([2, 1]);
});

test("the plugin gets no token or session variable, and a title is text, not a command", async () => {
  const s = setup();
  await s.add();
  const title = `$(touch ${s.home}/pwned); \`touch ${s.home}/pwned\` && "x"`;
  expect(await start(s, title)).toBe(0);
  const seen = readFileSync(s.envFile, "utf8");
  for (const key of ["SECRET_TOKEN", "CLAUDE_CODE_SESSION_ID", "ANTHROPIC_API_KEY"]) expect(seen).not.toContain(key);
  expect(seen).toContain("PATH=");
  expect(existsSync(join(s.home, "pwned"))).toBeFalse();
  const input = JSON.parse(readFileSync(s.starts, "utf8"));
  expect(input).toMatchObject({ version: 1, title, cwd: realpathSync(s.home), lang: "en" });
  expect(input.finish.slice(-3)).toEqual(["plugin", "finish", input.run]);
  expect(readFileSync(input.taskFile, "utf8")).toBe("do the work");
  expect(statSync(input.taskFile).mode & 0o777).toBe(0o600);
});

test("a yes belongs to that directory and that entry, also when the content is the same", async () => {
  const s = setup();
  await s.add();
  await s.run();
  s.agree();
  const other = join(s.home, "copy");
  cpSync(s.dir, other, { recursive: true });
  expect(await s.cmd(["add", other], { tty: true, confirm: () => "yes" })).toBe(0);
  expect(await s.run()).toBe(0);
  expect(s.started()).toBe(0);
  // The command is a link: pointing it elsewhere turns the plugin off.
  const linked = setup();
  cpSync(join(linked.dir, "start.sh"), join(linked.dir, "twin.sh"));
  symlinkSync("start.sh", join(linked.dir, "entry"));
  writeFileSync(join(linked.dir, "plugin.json"), JSON.stringify({ version: 1, name: "crew", description: "d", when: "w", command: ["entry"] }));
  await linked.add();
  await linked.run();
  linked.agree();
  rmSync(join(linked.dir, "entry"));
  symlinkSync("twin.sh", join(linked.dir, "entry"));
  expect(checkPlugin(linked.env, "crew")).toBe("changed");
  expect(await linked.run()).toBe(4);
  expect(linked.started()).toBe(0);
}, 30_000);

const reply = (wake: string) => `{"v":1,"command":"dm","stored":true,"wake":"${wake}","exit":0}`;
test("only a clear answer of ocs counts as told, and a late attempt overwrites nothing", async () => {
  for (const wake of ["garbage", "skipped", "failed", "unknown"]) {
    const s = setup();
    await s.add();
    await start(s);
    const [run] = s.runs() as [Run];
    writeFileSync(join(s.home, "dm-fails"), reply(wake) + "\n");
    await s.cmd(["finish", run.id, "--file", s.result("done")]);
    expect([wake, s.runs()[0]!.notify]).toEqual([wake, "unknown"]);
    rmSync(join(s.home, "dm-fails"));
    await s.cmd(["runs", run.id]);
    expect(s.runs()[0]!.notify).toBe("told");
  }
  // While one attempt is under way another takes over, or one already got through.
  for (const [edit, left] of [['s/"notifyGen":1/"notifyGen":2/', "sending"], ['s/"notify":"sending"/"notify":"told"/', "told"]] as const) {
    const s = setup();
    await s.add();
    await start(s);
    const [run] = s.runs() as [Run];
    const record = join(s.state, "plugins/runs", run.id + ".json");
    writeFileSync(join(s.home, "during"), `sed '${edit}' '${record}' > '${record}.x' && mv '${record}.x' '${record}'\n`);
    writeFileSync(join(s.home, "dm-fails"), reply(left === "sending" ? "accepted" : "unknown") + "\n");
    await s.cmd(["finish", run.id, "--file", s.result("done")]);
    expect(s.runs()[0]!.notify).toBe(left);
  }
}, 30_000);

test("anything but one well-formed answer is unknown; bytes split in the middle of a letter are not damaged", async () => {
  for (const answer of [
    `echo '{"accepted":true}'; echo '{"accepted":false}'`, `echo '{"accepted":true,"ref":7}'`, `echo '{"accepted":true,"message":{"a":1}}'`,
    `echo '{"accepted":"yes"}'`, "echo null", `echo started; echo '{"accepted":true}'`,
  ]) {
    const s = setup(answer);
    await s.add();
    expect([answer, await start(s)]).toEqual([answer, 2]);
    expect(s.runs()[0]!.state).toBe("unknown");
  }
  const s = setup(`printf '\\n{"accepted":true,"message":"\\344'; sleep 0.3; printf '\\270\\255"}\\n\\n'`);
  await s.add();
  expect(await start(s)).toBe(0);
  expect(s.runs()[0]).toMatchObject({ state: "accepted", message: "中" });
}, 30_000);

test("a yes used while its answer is being delivered stays used", async () => {
  const s = setup();
  await s.add();
  await s.run();
  const [run] = openAsks(s.desk) as [Ask];
  const hash = run.run_for!.hash;
  await ask(s.desk, S, "send this", Date.now(), { chat: "oc_x", hash: "none" });
  const m = { chat: "oc_y", title: "G", text: "hello" };
  await hold(s.desk, S, m);
  s.agree();
  const used: unknown[] = [];
  s.desk.exec = async (...c) => {
    if (c[0] === "ocs" && used.length === 0) used.push(useRun(s.desk, run.id), await hold(s.desk, S, m));
    return reply("accepted");
  };
  await pollAsks(s.desk);
  expect(used[1]).toBe("go");
  expect(agreedRun(s.desk, hash)).toBeUndefined();
  expect(await hold(s.desk, S, m)).not.toBe("go");
});

test("a damaged record or another request under the same id stops it: nothing overwritten, used or started", async () => {
  for (const kept of ["{", "", JSON.stringify({ id: "ID", hash: "other", plugin: "crew", owner: S, state: "accepted", title: "t", created: 1 })]) {
    const s = setup();
    await s.add();
    await s.run();
    s.agree();
    const [asked] = s.desk.db.query("select v from local where k like 'ask:%'").all() as { v: string }[];
    const id = (JSON.parse(asked!.v) as Ask).id, record = join(s.state, "plugins/runs", id + ".json");
    mkdirSync(join(s.state, "plugins/runs"), { recursive: true });
    writeFileSync(record, kept.replace("ID", id));
    expect(await s.run()).toBe(4);
    expect([s.started(), readFileSync(record, "utf8")]).toEqual([0, kept.replace("ID", id)]);
    expect((s.desk.get<Ask>("ask:" + id)!).run_for!.used).toBeUndefined();
    if (kept.includes("other")) continue;
    s.out.length = 0;
    expect(await s.cmd(["runs"])).toBe(0);
    expect(s.out.join("\n")).toContain(id + "  damaged");
    expect(await s.cmd(["runs", id])).toBe(4);
    expect(await s.cmd(["finish", id, "--file", s.result("x")])).toBe(4);
  }
  // A task left by a crash before its record: the same one is taken up, another one stops it.
  const s = setup();
  await s.add();
  await s.run();
  s.agree();
  const id = (JSON.parse((s.desk.db.query("select v from local where k like 'ask:%'").get() as { v: string }).v) as Ask).id;
  mkdirSync(join(s.state, "plugins/runs"), { recursive: true });
  writeFileSync(join(s.state, "plugins/runs", id + ".task"), "half");
  expect(await s.run()).toBe(4);
  writeFileSync(join(s.state, "plugins/runs", id + ".task"), "do the work");
  expect(await s.run()).toBe(0);
  expect(s.started()).toBe(1);
  expect(readdirSync(join(s.state, "plugins/runs")).filter((f) => f.endsWith(".tmp"))).toEqual([]);
}, 30_000);

test("with --json stdout is one line of JSON, what a person reads goes elsewhere", async () => {
  const s = setup();
  const one = async (args: string[], more: Partial<PluginDeps> = {}) => {
    s.out.length = 0;
    const code = await s.cmd([...args, "--json"], more);
    expect([args[0], args[1], s.out.length]).toEqual([args[0], args[1], 1]);
    return { code, data: JSON.parse(s.out[0]!) };
  };
  const tty = { tty: true, confirm: () => "yes" }, run = ["run", "crew", "--title", "T", "--file", s.task, "--cwd", s.home];
  await one(["add", s.dir], tty);
  await one(["list"]);
  expect((await one(run)).data.state).toBe("waiting");
  s.agree();
  const { data } = await one(run);
  expect((await one(run)).data.run).toBe(data.run);
  await one(["finish", data.run, "--file", s.result("done")]);
  await one(["runs"]);
  await one(["runs", data.run]);
  await one([...run, "--again"], tty);
  await one(run, tty);
  await one(["remove", "crew"], tty);
});

test("a relative home reaches the plugin as an absolute one", async () => {
  const s = setup(), was = process.cwd();
  process.chdir(s.home);
  try {
    const env = { ...s.env, SHIKIGAMI_HOME: "s", OCS_HOME: "o" };
    await s.cmd(["add", s.dir], { env, tty: true, confirm: () => "yes" });
    expect(await s.run("T", [], { env, tty: true, confirm: () => "yes" })).toBe(0);
  } finally { process.chdir(was); }
  const seen = readFileSync(s.envFile, "utf8");
  expect(seen).toContain("SHIKIGAMI_HOME=" + realpathSync(s.home) + "/s\n");
  expect(seen).toContain("OCS_HOME=" + realpathSync(s.home) + "/o\n");
  expect(JSON.parse(readFileSync(s.starts, "utf8")).taskFile.startsWith("/")).toBeTrue();
});

const KEPT = ["id", "plugin", "title", "cwd", "owner", "hash", "created", "pid", "state", "notify"];
test("a record that lacks a field, or says what is never written, is damaged: no yes is used on it", async () => {
  const s = setup();
  await s.add();
  await s.run();
  s.agree();
  const asked = JSON.parse((s.desk.db.query("select v from local where k like 'ask:%'").get() as { v: string }).v) as Ask;
  const dir = join(s.state, "plugins/runs"), record = join(dir, asked.id + ".json");
  mkdirSync(dir, { recursive: true });
  const whole = { id: asked.id, plugin: "crew", title: "Fix it", cwd: s.home, owner: S, hash: asked.run_for!.hash, created: 1, pid: 1, state: "accepted", notify: "none" };
  const result = { hash: "h", failed: false, at: 1 };
  const bad: object[] = [...KEPT.map((key) => ({ ...whole, [key]: undefined })), { ...whole, state: "completed" }, { ...whole, result }, { ...whole, state: "starting", result },
    { ...whole, state: "completed", result: { ...result, failed: "no" } }, { ...whole, notify: "maybe" }, { ...whole, created: "1" }, { ...whole, ref: 7 }, { ...whole, notifyGen: "1" }];
  for (const broken of bad) {
    const bytes = JSON.stringify(broken);
    writeFileSync(record, bytes);
    expect([bytes, await s.run()]).toEqual([bytes, 4]);
    expect([s.started(), readFileSync(record, "utf8"), s.desk.get<Ask>("ask:" + asked.id)!.run_for!.used]).toEqual([0, bytes, undefined]);
  }
  for (const key of KEPT) {
    const bytes = JSON.stringify({ ...whole, state: "starting", pid: 2 ** 30, [key]: undefined });
    writeFileSync(record, bytes);
    s.out.length = 0;
    expect(await s.cmd(["runs"])).toBe(0);
    expect(s.out.join("\n")).toContain(asked.id + "  damaged");
    expect(readFileSync(record, "utf8")).toBe(bytes);
  }
}, 60_000);

test("a result that is gone or changed is not shown, and the record stays", async () => {
  const s = setup();
  await s.add();
  await start(s);
  const [run] = s.runs() as [Run];
  writeFileSync(join(s.home, "dm-fails"), reply("unknown") + "\n");
  await s.cmd(["finish", run.id, "--file", s.result("done")]);
  rmSync(join(s.home, "dm-fails"));
  const record = join(s.state, "plugins/runs", run.id + ".json"), kept = join(s.state, "plugins/runs", run.id + ".result");
  const bytes = readFileSync(record, "utf8"), told = s.told();
  for (const harm of [() => writeFileSync(kept, "something else"), () => rmSync(kept), () => mkdirSync(kept)]) {
    harm();
    s.out.length = 0; s.errs.length = 0;
    expect(await s.cmd(["runs", run.id])).toBe(4);
    expect(await s.cmd(["finish", run.id, "--file", s.result("done")])).toBe(4);
    expect([s.out, s.errs.join("\n").includes(kept), readFileSync(record, "utf8"), s.told()]).toEqual([[], true, bytes, told]);
  }
}, 30_000);

test("a list of plugins that cannot be read is said and left as it is", async () => {
  const good = { path: "p", file: "f", manifest: "m", entry: "e", added: 1 };
  for (const bytes of ["{", "", "null", "[]", '{"v":1}', '{"v":1,"plugins":[]}', '{"v":1,"plugins":{"crew":null}}', JSON.stringify({ v: 1, plugins: { crew: { ...good, file: undefined } } }), JSON.stringify({ v: 1, plugins: { crew: { ...good, added: "1" } } })]) {
    const s = setup();
    await s.add();
    const registry = join(s.state, "plugins/registry.json");
    writeFileSync(registry, bytes);
    const tty = { tty: true, confirm: () => "yes" };
    for (const [args, more] of [[["list"], {}], [["add", s.dir], tty], [["remove", "crew"], tty]] as const) expect([bytes, args[0], await s.cmd([...args], more)]).toEqual([bytes, args[0], 4]);
    expect(await s.run()).toBe(4);
    expect(s.errs.join("\n")).toContain(registry);
    expect([readFileSync(registry, "utf8"), pluginHint("en", "shikigami", s.env), openAsks(s.desk).length, s.started()]).toEqual([bytes, "", 0, 0]);
  }
}, 30_000);

test("the user's own terminal can agree too: `oncall answer` shows the whole request; words there start nothing", async () => {
  const s = setup();
  await s.add();
  const said: string[] = [];
  const terminal = (typed: string, person = true) => answer(s.desk, [], "en", { person, running: true, ask: () => typed, say: (x) => said.push(x) });
  expect(await s.run()).toBe(0);
  expect(() => terminal("y", false)).toThrow();
  terminal("yes, but later");
  expect(said.join("\n")).toContain("do the work");
  await s.run();
  expect(s.started()).toBe(0);
  terminal("y");
  expect(await s.run()).toBe(0);
  expect(s.started()).toBe(1);
});

test("a command that is a link runs under the link's own name, so that a virtual environment is found", async () => {
  const s = setup(), link = join(s.dir, "tool"), seen = join(s.home, "argv0");
  symlinkSync("/bin/sh", link);
  writeFileSync(join(s.dir, "plugin.json"), JSON.stringify({ version: 1, name: "crew", description: "Runs a crew", when: "big jobs", command: [link, "-c", `printf %s "$0" > '${seen}'; echo '{"accepted":true}'`] }));
  await s.add();
  expect(await start(s)).toBe(0);
  expect(readFileSync(seen, "utf8")).toBe(link);
});
