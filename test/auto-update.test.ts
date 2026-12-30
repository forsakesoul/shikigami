// Shikigami keeps itself current: when it looks, when it waits, who installs, and what a session hears. Nothing here
// touches a real installation: the program, the installer, the release page and every home are made up.
import { afterAll, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { keepCurrent, maybeNotice, newsFor, updateCheck, working } from "../src/auto-update.ts";
import { news } from "../src/news.ts";
import { cmdAuto, cmdUpgrade, fetchLatest, upgradeHelp } from "../src/upgrade.ts";
import { alone, autoUpdates, goesFirst, installing, noteFound, readFound, type Env } from "../src/update-state.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";

autoCleanupTempDirs();
let tag = "v0.4.0", asked = 0, before: string[] = [];
const server = Bun.serve({ port: 0, fetch: () => { asked++; const tag = before.shift() ?? now(); return tag === "" ? new Response("", { status: 503 }) : Response.json({ tag_name: tag }); } });
afterAll(() => server.stop(true));
const now = () => tag;
const NOW = Date.parse("2026-12-29T10:00:00Z") / 1000;

let home = "", bin = "", env: Env = {};
const installs = () => (existsSync(join(home, "installs")) ? readFileSync(join(home, "installs"), "utf8").trim().split("\n").length : 0);
const program = (v: string) => { writeFileSync(bin, "#!/bin/sh\necho shikigami " + v + "\n"); chmodSync(bin, 0o755); };
const installer = (last: string) => writeFileSync(join(home, "install.sh"), `echo x >> "${home}/installs"
${last}`);
const WORKS = `printf '#!/bin/sh\\necho shikigami %s\\n' "\${SHIKIGAMI_VERSION#v}" > "$SHIKIGAMI_INSTALL_DIR/.new"; chmod 755 "$SHIKIGAMI_INSTALL_DIR/.new"; mv -f "$SHIKIGAMI_INSTALL_DIR/.new" "$SHIKIGAMI_INSTALL_DIR/shikigami"`;
beforeEach(() => {
  tag = "v0.4.0"; asked = 0; before = [];
  home = tempDir("auto-update-"); bin = join(home, "shikigami");
  env = { HOME: home, PATH: process.env.PATH, SHIKIGAMI_UPGRADE_LATEST_URL: server.url.href, SHIKIGAMI_UPGRADE_INSTALLER: join(home, "install.sh") };
  program("0.3.0"); installer(WORKS);
});
const look = (more: object = {}) => updateCheck("0.3.0", { env, execPath: bin, now: () => NOW, working: () => false, place: 0, log: () => {}, err: () => {}, ...more });

test("a new version is installed by itself, and the next look is an hour away", async () => {
  expect(await look()).toBe("done");
  expect(readFileSync(bin, "utf8")).toContain("0.4.0");
  expect(readFound(env)).toMatchObject({ latest: "0.4.0", next_at: NOW + 3600, fails: 0 });
  expect(await updateCheck("0.4.0", { env, execPath: bin, now: () => NOW })).toBe("current");
  expect(installs()).toBe(1);
});

test("not where it is turned off, in CI, from source, or offline", async () => {
  cmdAuto("off", { env, log: () => {} });
  expect(await look()).toBe("off");
  cmdAuto("on", { env, log: () => {} });
  for (const k of ["CI", "SHIKIGAMI_NO_UPDATE_CHECK"]) expect(await look({ env: { ...env, [k]: "1" } })).toBe("off");
  expect(await look({ execPath: "/opt/homebrew/bin/bun" })).toBe("off");
  tag = "";
  expect(await look()).toBe("failed");
  expect(readFound(env)).toMatchObject({ next_at: NOW + 600 });
  expect(readFound(env).fails ?? 0).toBe(0);
  expect(installs()).toBe(0);
});

test("computers take a new version one after the other", async () => {
  const H = 3600, at = (h: number, more: object = {}) => look({ place: 0.5, now: () => NOW + h * H, ...more });
  expect(await at(0)).toBe("later");
  expect(readFound(env)).toMatchObject({ first: "0.4.0", next_at: NOW + H });
  expect(await at(1)).toBe("later");
  expect(readFound(env).next_at).toBe(NOW + 1.5 * H); // when it is its turn, not an hour later
  expect(installs()).toBe(0);
  expect(await at(1.5)).toBe("done");
});

test("with a release every few hours it is never more than half a day behind", async () => {
  const got: string[] = [];
  for (let h = 0; h <= 12; h += 2) { tag = "v0." + (4 + h) + ".0"; got.push(await look({ place: 1, now: () => NOW + h * 3600 })); }
  expect(got).toEqual([...Array(6).fill("later"), "done"]);
});

test("a version that was taken back is not installed, and whoever has it gets the next at once", async () => {
  expect(await look({ place: 1 })).toBe("later");
  tag = "v0.3.0";
  expect(await look({ place: 1, now: () => NOW + 7 * 3600 })).toBe("current");
  tag = "v0.4.0"; // published again: it starts anew
  expect(await look({ place: 1, now: () => NOW + 8 * 3600 })).toBe("later");
  program("0.4.0"); tag = "v0.3.0";
  const has = () => updateCheck("0.4.0", { env, execPath: bin, now: () => NOW, working: () => false, place: 1, log: () => {}, err: () => {} });
  expect(await has()).toBe("current");
  tag = "v0.4.1";
  expect(await has()).toBe("done");
});

test("the computer that goes first does not wait, whatever the app writes about updates", async () => {
  const mine = () => look({ place: undefined });
  expect(cmdAuto("first", { env, log: () => {} })).toBe(0);
  writeFileSync(join(home, ".shikigami", "update.json"), JSON.stringify({ auto: true }));
  expect([goesFirst(env), await mine()]).toEqual([true, "done"]);
  expect(cmdAuto("on", { env, log: () => {} })).toBe(0);
  expect(goesFirst(env)).toBe(false);
  for (const lang of ["en", "zh", "ja", "es"] as const) expect(upgradeHelp(lang)).toContain("--auto first");
});

test("taken back while it is fetched: no failure, and nothing was changed", async () => {
  installer("exit 22");
  before = ["v0.4.0", "v0.4.0"]; tag = "v0.3.0";
  const said: string[] = [];
  expect(await look({ lang: "en", err: (s: string) => said.push(s) })).toBe("waits");
  expect(said).toEqual(["shikigami: 0.4.0 was taken back; nothing was changed"]);
  expect(readFound(env).fails ?? 0).toBe(0);
  expect(readFileSync(bin, "utf8")).toContain("0.3.0");
  expect(await look()).toBe("current");
});

test("whoever turned updates off in the app has them off here, until they choose anew", () => {
  expect(autoUpdates(env, "darwin")).toBe(true);
  const dir = join(home, "Library", "Application Support", "Shikigami");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "updater.json"), JSON.stringify({ lastCheck: "2026-12-29T10:00:00Z" }));
  expect(autoUpdates(env, "darwin")).toBe(false);
  expect(autoUpdates(env, "linux")).toBe(true);
  writeFileSync(join(dir, "updater.json"), JSON.stringify({ automaticDownloads: true }));
  expect(autoUpdates(env, "darwin")).toBe(true);
  writeFileSync(join(dir, "updater.json"), "{}");
  expect(cmdAuto("on", { env, log: () => {} })).toBe(0);
  expect(autoUpdates(env, "darwin")).toBe(true);
  expect(cmdAuto("maybe", { env, err: () => {} })).toBe(1);
});

test("it waits while on-call writes, tries again soon, and does not wait forever", async () => {
  expect(await look({ working: () => true, quiet: 0 })).toBe("waits");
  expect(readFound(env)).toMatchObject({ waits: NOW, next_at: NOW + 300 });
  expect(installs()).toBe(0);
  let left = 2;
  expect(await look({ working: () => left-- > 0, pause: 1 })).toBe("done");
  program("0.3.0");
  noteFound(env, { waits: NOW });
  expect(await look({ working: () => true, quiet: 0, now: () => NOW + 2 * 3600 })).toBe("done");
});

test("what counts as work: a draft or a message on its way, or a running task, while the service is alive", () => {
  const at = Date.now(), state = join(home, "s"), e = { ...env, SHIKIGAMI_HOME: state };
  expect(working(e, at)).toBe(false);
  mkdirSync(join(state, "oncall"), { recursive: true });
  const desk = new Database(join(state, "oncall", "desk.sqlite")), put = (k: string, v: unknown) => desk.run("insert or replace into local values(?,?)", [k, JSON.stringify(v)]);
  desk.exec("create table local(k text primary key,v text)");
  put("heartbeat", at); put("room:a", null); put("room:b", { status: "delivered" });
  expect(working(e, at)).toBe(false);
  put("room:b", { status: "drafting" });
  expect(working(e, at)).toBe(true);
  put("room:b", { status: "drafting", until: at - 2 * 60_000 });
  expect(working(e, at)).toBe(false); // its time is over: the app was signed out while it was written
  put("room:b", { status: "drafting", until: at + 60_000 });
  expect(working(e, at)).toBe(true);
  put("room:b", { status: "sending" });
  expect(working(e, at)).toBe(true);
  expect(working(e, at + 10 * 60_000)).toBe(false); // left behind by a service that is gone
  put("room:b", { status: "idle" });
  const tasks = new Database(join(state, "state.sqlite"));
  tasks.exec("create table control(k text primary key,v text); create table runs(id text,ended integer)");
  tasks.run("insert into control values('heartbeat',?)", [String(at)]);
  expect(working(e, at)).toBe(false);
  tasks.run("insert into runs values('r1',null)");
  expect(working(e, at)).toBe(true);
});

test("two at once install once", async () => {
  installer("sleep 1\n" + WORKS);
  const by = (wait: number) => cmdUpgrade("0.3.0", { check: false, json: false }, { env, execPath: bin, wait, log: () => {}, err: () => {} });
  // As two processes would: the lock belongs to whoever is first.
  let free = () => {};
  const held = alone(env, 0, () => {}, () => new Promise<void>((r) => { free = r; }));
  await Bun.sleep(20);
  expect(installing(env)).toBe(true); // a poller keeps running the old program for so long
  expect(await by(0)).toBe(75);
  expect(await look()).toBe("waits");
  expect(readFound(env).fails ?? 0).toBe(0);
  const waiting = by(5000);
  await Bun.sleep(50);
  program("0.4.0"); // the first one is done
  free(); await held;
  expect(installing({ HOME: join(home, "nobody") })).toBe(false);
  expect(await waiting).toBe(0);
  expect(installing(env)).toBe(false);
  expect(installs()).toBe(0);
});

// The update restarts the service that started it. launchd then ends what is left in the service's process group.
test.skipIf(process.platform === "win32")("the process in the background is in a group of its own", async () => {
  expect(keepCurrent(env, NOW, ["/bin/sh", "-c", 'echo $$ $(ps -o pgid= -p $$) end'], bin)).toBe(true);
  const log = join(home, ".cache", "shikigami", "update.log");
  for (let i = 0; i < 100 && !readFileSync(log, "utf8").includes("end"); i++) await Bun.sleep(50);
  const [pid, group] = readFileSync(log, "utf8").trim().split(/\s+/);
  expect(Number(pid)).toBeGreaterThan(0);
  expect(group).toBe(pid!);
});

test("a failure is tried again later and later, and told after the third", async () => {
  installer("exit 1");
  const said: string[] = [], hear = (at = NOW) => maybeNotice("0.3.0", ["status"], { ...env, SHIKIGAMI_LANG: "en" }, at, (s) => said.push(s));
  const next: number[] = [];
  for (let i = 0; i < 4; i++) { expect(await look()).toBe("failed"); next.push((readFound(env).next_at! - NOW) / 3600); hear(); }
  expect(next).toEqual([1, 2, 4, 6]);
  expect(said).toHaveLength(1);
  expect(said[0]).toContain("0.4.0 is available (you have 0.3.0), but it could not be installed automatically (upgrade failed");
  expect(readFileSync(bin, "utf8")).toContain("0.3.0");
  hear(NOW + 86400);
  expect(said).toHaveLength(2);
  installer(WORKS);
  expect(await look()).toBe("done");
  expect(readFound(env).fails).toBe(0);
});

test("with updates off a session hears of a new version once a day; else nothing", () => {
  const said: string[] = [], hear = (at: number, args = ["status"]) => maybeNotice("0.3.0", args, env, at, (s) => said.push(s));
  noteFound(env, { latest: "0.4.0", checked_at: NOW });
  hear(NOW);
  expect(said).toEqual([]);
  cmdAuto("off", { env, log: () => {} });
  hear(NOW, ["lark", "status", "--json"]);
  expect(said).toEqual([]);
  hear(NOW); hear(NOW + 60); hear(NOW + 86400);
  expect(said).toHaveLength(2);
  expect(said[0]).toContain("ask before you run");
  noteFound(env, { latest: "0.5.0" });
  hear(NOW + 86460);
  expect(said).toHaveLength(3);
});

test("an open session hears of an update once, with what changes for it and where its skill is", () => {
  mkdirSync(join(home, ".claude", "skills", "shikigami"), { recursive: true });
  writeFileSync(join(home, ".claude", "skills", "shikigami", "SKILL.md"), "mine");
  const a = { ...env, CLAUDE_CODE_SESSION_ID: "a" }, b = { ...env, CLAUDE_CODE_SESSION_ID: "b" };
  const table = Object.fromEntries(["0.3.0", "0.4.0", "0.5.0"].map((v) => [v, { en: "new in " + v, zh: "", ja: "", es: "" }]));
  expect(newsFor("0.3.0", env, "en", table)).toBe("");
  expect(newsFor("0.3.0", a, "en", table)).toBe("");
  expect(newsFor("0.5.0", a, "en", table)).toBe("shikigami was updated to 0.5.0: new in 0.5.0; new in 0.4.0. Read the skill again: " + join(home, ".claude", "skills", "shikigami", "SKILL.md"));
  expect(newsFor("0.5.0", a, "en", table)).toBe("");
  expect(newsFor("0.5.0", b, "en", table)).toBe(""); // began with it
  expect(newsFor("0.5.1", b, "en", table)).toStartWith("shikigami was updated to 0.5.1. Read");
});

test("--json keeps both streams clean, and the line comes with the next command", () => {
  const e = { ...env, CODEX_THREAD_ID: "t" }, said: string[] = [], run = (v: string, ...args: string[]) => maybeNotice(v, args, e, NOW, (s) => said.push(s));
  run("0.3.0", "lark", "status");
  run("0.4.0", "lark", "status", "--json");
  expect(said).toEqual([]);
  run("0.4.0", "lark", "status");
  run("0.4.0", "lark", "status");
  expect(said).toHaveLength(1);
});

test("the hook, which no session hears, leaves the news for the session's next command", () => {
  const e = { ...env, CLAUDE_CODE_SESSION_ID: "h" }, said: string[] = [], run = (v: string, ...args: string[]) => maybeNotice(v, args, e, NOW, (s) => said.push(s));
  run("0.3.0", "lark", "hook"); // it was open before the update, though it had not used shikigami yet
  run("0.4.0", "lark", "hook");
  expect(said).toEqual([]);
  run("0.4.0", "lark", "status");
  run("0.4.0", "lark", "hook");
  run("0.4.0", "lark", "status");
  expect(said).toHaveLength(1);
});

test("the look runs in the background, once for everybody who comes in that hour", async () => {
  const mark = join(home, "started"), self = ["/bin/sh", "-c", 'echo "$0" >> "' + mark + '"'];
  expect(keepCurrent(env, NOW, self, process.execPath)).toBe(false); // from source
  expect(keepCurrent({ ...env, CI: "1" }, NOW, self, bin)).toBe(false);
  expect(keepCurrent(env, NOW, self, bin)).toBe(true);
  expect(keepCurrent(env, NOW + 1, self, bin)).toBe(false);
  for (let i = 0; i < 100 && !existsSync(mark); i++) await Bun.sleep(20);
  expect(readFileSync(mark, "utf8")).toBe("_update-check\n");
  noteFound(env, { next_at: NOW + 3600 });
  expect(keepCurrent(env, NOW + 3601, self, bin)).toBe(true);
});

test("the public page is asked first, and the API only when that fails", async () => {
  const page = Bun.serve({ port: 0, fetch: () => new Response(null, { status: 302, headers: { location: "https://github.com/leeguooooo/shikigami/releases/tag/v0.9.0" } }) });
  try {
    expect(await fetchLatest({ ...env, SHIKIGAMI_UPGRADE_LATEST_PAGE_URL: page.url.href })).toEqual({ tag: "v0.9.0" });
    expect(asked).toBe(0);
    expect(await fetchLatest({ ...env, SHIKIGAMI_UPGRADE_LATEST_PAGE_URL: server.url.href })).toEqual({ tag: "v0.4.0" });
  } finally { page.stop(true); }
});

test("news is short and in every language", () => {
  for (const [v, lines] of Object.entries(news)) for (const [lang, line] of Object.entries(lines)) expect([v, lang, line.length > 0 && line.length <= 160]).toEqual([v, lang, true]);
});
