// Signing in to DingTalk with a dws that is made up.
import type { ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { beforeEach, expect, test } from "bun:test";
import { LOCALES } from "../src/i18n.ts";
import { PACKAGES, program, VERSION, type InstallDeps } from "../src/platforms/dingtalk/install.ts";
import { DingtalkSignIn, heard, signInWords, walk, type SignInDeps } from "../src/platforms/dingtalk/signin.ts";
import { dwsCommand } from "../src/platforms/oncall-dws.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const w = signInWords.en;
let runs: { args: string[]; child: ChildProcess; says(text: string): void; ends(code: number): void; killed: boolean }[], signedIn: boolean, here: boolean, d: SignInDeps, s: DingtalkSignIn;
beforeEach(() => {
  runs = []; signedIn = false; here = true;
  d = { here: () => here, program: async () => ({ bin: "/made-up/dws" }), start: (_, args) => {
    const child = Object.assign(new EventEmitter(), { stderr: new PassThrough(), kill: () => { run.killed = true; return true; } }) as unknown as ChildProcess;
    const run = { args, child, killed: false, says: (t: string) => { (child.stderr as PassThrough).write(t); }, ends: (code: number) => { child.emit("close", code); } };
    runs.push(run);
    return child;
  } };
  s = new DingtalkSignIn(() => { if (!signedIn) throw Error("nobody"); }, d);
});
const step = (field: string) => s.step(field, "en"), tick = () => Bun.sleep(5);
const begun = async (how = "agree") => { await step("start"); await step(how); await tick(); return runs.at(-1)!; };

test("the user agrees, scans in the browser, and the window goes on by itself", async () => {
  here = false;
  expect(await step("start")).toEqual({ done: false, next: "agree", text: w.about + "\n\n" + w.tool, also: { label: w.intl, next: "intl" } });
  expect(runs).toHaveLength(0); // nothing before the user agreed
  expect(await step("agree")).toMatchObject({ next: "wait", text: w.fetching });
  await tick();
  expect(runs[0]!.args).toEqual(["auth", "login", "--format", "json"]);
  expect(await step("wait")).toMatchObject({ next: "wait", text: w.opening });
  runs[0]!.says("Waiting for authori"); runs[0]!.says("zation...");
  await tick();
  expect(await step("wait")).toMatchObject({ next: "wait", text: w.page });
  signedIn = true;
  runs[0]!.ends(0);
  expect(await step("wait")).toEqual({ done: true, live: true, text: w.done });
});

test("an organization that has to agree first, a no, nobody there and no network are told apart", async () => {
  let r = await begun();
  r.says("等待提交申请中"); await tick();
  expect((await step("wait")).text).toBe(w.apply);
  r.says("等待管理员审批中"); await tick();
  expect((await step("wait")).text).toBe(w.approval);
  r.ends(1);
  expect(await step("wait")).toMatchObject({ next: "again", text: w.why.approval });
  for (const [said, why] of [["授权超时", "time"], ["dial tcp: no such host", "offline"], ["该组织尚未开启CLI数据访问权限", "denied"], ["something else", "failed"]] as const) {
    r = await begun("again");
    r.says(said); await tick(); r.ends(1);
    expect(await step("wait")).toMatchObject({ done: false, next: "again", text: w.why[why] });
  }
  // It ends well and nobody is signed in: not taken for connected.
  r = await begun(); r.ends(0);
  expect(await step("wait")).toMatchObject({ done: false, text: w.why.failed });
  expect(heard("Waiting for authorization... Authorization timeout", "opening")).toBe("time");
});

test("closing the window ends dws, and what it says afterwards changes nothing", async () => {
  const r = await begun("intl");
  expect(r.args).toContain("--intl");
  await step("close");
  expect(r.killed).toBeTrue();
  signedIn = true; r.ends(0);
  expect(await step("wait")).toMatchObject({ done: false });
  // Closed while the program is being fetched: none is started.
  let give = (_: { bin: string }) => {};
  d.program = () => new Promise((done) => { give = done; });
  await step("start"); await step("agree"); s.stop();
  give({ bin: "/made-up/dws" }); await tick();
  expect(runs).toHaveLength(1);
});

test("the same in a terminal, and nothing without a yes", async () => {
  const said: string[] = [];
  expect(await walk(s, "en", false, async () => "", (t) => said.push(t))).toBeFalse();
  expect([runs.length, said.at(-1)]).toEqual([0, w.none]);
  signedIn = true;
  expect(await walk(s, "en", true, async () => "y", (t) => said.push(t), async () => { await tick(); runs[0]!.ends(0); })).toBeTrue();
  expect([runs[0]!.args.includes("--intl"), said.at(-1)]).toEqual([true, w.done]);
});

test("dws is installed only as it was published, and the user's own is left alone", async () => {
  const home = tempDir("dws-in-"), env = { HOME: home, PATH: join(home, "bin"), SHIKIGAMI_HOME: join(home, "s") }, mine = join(home, "s", "tools", "dws", "dws"), body = new TextEncoder().encode("a made-up package");
  const real = PACKAGES["linux-x64"]!.sha256, sum = createHash("sha256").update(body).digest("hex");
  const deps = (more: Partial<InstallDeps> = {}): InstallDeps => ({ fetch: (async () => new Response(body)) as unknown as typeof fetch, platform: "linux", arch: "x64", unpack: (_, dir) => { writeFileSync(join(dir, "dws"), "new"); return true; }, version: () => "dws version v" + VERSION, ...more });
  try {
    expect(await program(env, deps())).toEqual({ lacks: "checksum" });
    PACKAGES["linux-x64"]!.sha256 = sum;
    for (const [status, lacks] of [[404, "gone"], [500, "download"]] as const) expect(await program(env, deps({ fetch: (async () => new Response("", { status })) as unknown as typeof fetch }))).toEqual({ lacks });
    expect(await program(env, deps({ arch: "mips" }))).toEqual({ lacks: "system" });
    expect(await program(env, deps({ version: () => "" }))).toEqual({ lacks: "broken" });
    expect(existsSync(mine)).toBeFalse();
    expect(await program(env, deps())).toEqual({ bin: mine });
    expect(readdirSync(join(home, "s", "tools", "dws"))).toEqual(["dws"]);
    // Ours is brought to the version of today; it stays where that does not work.
    writeFileSync(mine, "old");
    let asked = 0;
    const old = { version: () => (asked++ === 0 ? "dws version v1.0.1" : "dws version v" + VERSION) };
    expect(await program(env, deps({ ...old, fetch: (async () => { throw Error("offline"); }) as unknown as typeof fetch }))).toEqual({ bin: mine });
    expect(readFileSync(mine, "utf8")).toBe("old");
    asked = 0;
    expect(await program(env, deps(old))).toEqual({ bin: mine });
    expect(readFileSync(mine, "utf8")).toBe("new");
    // The user's own, whatever its version.
    expect(dwsCommand(env)).toBe(mine); // what a session types, before the user has one of their own
    mkdirSync(join(home, "bin")); writeFileSync(join(home, "bin", "dws"), "#!/bin/sh\n", { mode: 0o755 });
    expect(dwsCommand(env)).toBe("dws");
    expect(await program(env, deps({ version: () => "dws version v0.1.0" }))).toEqual({ bin: join(home, "bin", "dws") });
  } finally { PACKAGES["linux-x64"]!.sha256 = real; }
});

test("every language has every text", () => {
  for (const l of LOCALES) { const x = signInWords[l]; for (const t of [x.about, x.tool, x.intl, x.fetching, x.opening, x.page, x.apply, x.approval, x.done, x.go, x.none, ...Object.values(x.why), ...Object.values(x.lacks)]) expect(t.length).toBeGreaterThan(3); expect(x.yes.test("y")).toBeTrue(); expect(x.yes.test("")).toBeFalse(); }
});
