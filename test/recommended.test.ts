// What is recommended with Shikigami. The computer and every installer are made up: nothing is fetched or installed.
import { beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locale } from "../src/i18n.ts";
import { byUse, cmdRecommend, download, EXTRAS, newestRex, Recommended, RELEASES, sumOf, type ExtraDeps, type ExtraId, type Fault } from "../src/recommended.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let there: Set<string>, apps: Set<string>, ran: string[], ends: Partial<Record<ExtraId, Fault | "nothing" | "throws">>, ready: boolean, mark: string;
beforeEach(() => { mark = ""; there = new Set(); apps = new Set(); ran = []; ends = {}; ready = true; });
const deps = (more: Partial<ExtraDeps> = {}): ExtraDeps => ({
  env: {}, platform: "darwin", arch: "arm64", kernel: "25.1.0",
  rex: () => mark, settle: (w) => { mark = w; },
  has: (n) => there.has(n), app: (...n) => n.some((x) => apps.has(x)),
  ais: () => [...(ready ? [{ id: "opencode" as const, name: "OpenCode", ready: true }] : []), ...(["codex", "claude"] as const).filter((x) => there.has(x)).map((id) => ({ id, name: id, ready: false }))],
  install: Object.fromEntries(EXTRAS.map((x) => [x.id, async (percent: (a: number, b: number) => void) => {
    ran.push(x.id); percent(1, 2);
    const end = ends[x.id];
    if (end === "throws") throw Error("x");
    if (end === "nothing") return undefined;
    if (end) return end;
    if (x.id === "rex") apps.add("Rex"); else there.add(x.id);
    return undefined;
  }])) as ExtraDeps["install"], ...more,
});
const list = (d = deps(), l: Locale = "en") => { const r = new Recommended(d); r.look(l); return r.view(l).items as any[]; };
const ids = (d = deps(), l: Locale = "en") => list(d, l).map((x) => x.id);

test("only what this user has a use for, by the chat apps on the Mac and their language", () => {
  apps.add("LarkSuite");
  expect(ids()).toEqual(["rex", "lark-cli", "chrome-use", "ocs"]);
  apps = new Set(["DingTalk", "WhatsApp"]);
  expect(ids(deps(), "zh")).toEqual(["rex", "dws", "wacli", "stop-slop", "chrome-use", "ocs"]);
  apps = new Set(["Slack"]); // needs no program
  expect(ids()).toEqual(["rex", "chrome-use", "ocs"]);
});

test("where nothing tells which chat app it is, all are listed", () => {
  expect(ids()).toEqual(["rex", "lark-cli", "dws", "wacli", "wechat-use", "chrome-use", "ocs"]);
});

test("what is there already, and what cannot run here, is not listed", () => {
  there = new Set(["lark-cli", "chrome-use", "ocs"]); apps = new Set(["Rex", "Lark"]);
  expect(ids()).toEqual([]);
  there = new Set(); apps = new Set(["Lark", "WeChat"]);
  expect(ids(deps({ arch: "x64" }))).toEqual(["lark-cli", "chrome-use"]);
  expect(ids(deps({ kernel: "23.6.0" }))).not.toContain("rex"); // macOS 14
  expect(ids(deps({ platform: "linux", arch: "x64" }))).not.toContain("rex");
  expect(ids(deps({ platform: "win32", arch: "x64" }), "zh")).toContain("stop-slop");
});

test("an AI is offered only where there is none, and one of them is ticked", () => {
  expect(ids()).not.toContain("codex");
  ready = false;
  expect(list().filter((x) => ["codex", "claude"].includes(x.id)).map((x) => [x.id, x.on])).toEqual([["codex", true], ["claude", false]]);
  there.add("claude");
  expect(ids()).not.toContain("codex"); // signing in to the one that is there is the next thing
});

test("what carries a risk is left to the user, and everything says what it is in four languages", () => {
  ready = false;
  const all = list();
  expect(all.filter((x) => !x.on).map((x) => x.id)).toEqual(["claude", "wechat-use"]);
  for (const x of EXTRAS) for (const t of [x.line, x.note]) if (t) expect(Object.values(t).every((v) => v.length > 0)).toBe(true);
  expect(all.find((x) => x.id === "rex").link).toContain("superlogical.com/terms");
});

test("one that fails leaves the others alone, says why, and can be tried again", async () => {
  apps.add("Lark");
  const r = new Recommended(deps()), seen: string[] = [];
  r.look("en");
  ends = { rex: "check", "lark-cli": "throws", "chrome-use": "nothing" };
  r.changed = () => { for (const x of r.view("en").items as any[]) if (x.state === "works") seen.push(x.id + " " + (x.percent ?? "")); };
  expect(r.install(["rex", "lark-cli", "chrome-use", "ocs", "wechat-use", "nonsense"])).toBe(true);
  expect(r.install(["ocs"])).toBe(false); // one round at a time
  await r.done();
  expect(ran).toEqual(["rex", "lark-cli", "chrome-use", "ocs"]); // wechat-use was not on the list
  expect(seen).toContain("rex 50");
  expect((r.view("en").items as any[]).map((x) => [x.id, x.state, x.fault])).toEqual([["rex", "failed", "check"], ["lark-cli", "failed", "failed"], ["chrome-use", "failed", "failed"], ["ocs", "here", undefined]]);
  ends = {};
  r.look("en");
  expect((r.view("en").items as any[])[0].state).toBe("failed"); // a look does not hide it
  expect(r.install(["rex"])).toBe(true); await r.done();
  expect((r.view("en").items as any[])[0].state).toBe("here");
  expect(r.install(["rex", "ocs"])).toBe(false); // both are there
});

test("the command lists them, installs what is ticked, and what is named", async () => {
  apps.add("WeChat");
  const out: string[] = [], bad: string[] = [], go = (...a: string[]) => { out.length = bad.length = 0; return cmdRecommend(a, "en", new Recommended(deps()), (s) => { out.push(s); }, (s) => { bad.push(s); }); };
  expect(await go()).toBe(0);
  expect(out.join("\n")).toContain("[x] rex");
  expect(out.join("\n")).toContain("[ ] wechat-use");
  expect(ran).toEqual([]);
  ends = { rex: "download" };
  expect(await go("install")).toBe(1);
  expect(ran).toEqual(["rex", "chrome-use", "ocs"]);
  expect(bad.at(-1)).toBe("Try again: shikigami recommend install rex");
  ran = [];
  expect(await go("install", "wechat-use")).toBe(0);
  expect(ran).toEqual(["wechat-use"]);
  expect(await go("install", "lark-cli")).toBe(2); // not for this user, as things stand
  expect(await go("nonsense")).toBe(2);
  expect(await go("--json")).toBe(0);
  expect(JSON.parse(out[0]!).map((x: any) => x.id)).toEqual(["rex"]);
});

test("a download is counted, and one that was cut off is not taken", async () => {
  const dir = tempDir("recommended-"), body = new Uint8Array(1000).fill(7), from = (async () => new Response(body)) as unknown as typeof fetch, seen: number[] = [];
  const sum = await download("https://example.com/x", join(dir, "a"), (n) => { seen.push(n); }, 1000, from);
  expect(sum).toBe(new Bun.CryptoHasher("sha256").update(body).digest("hex"));
  expect([readFileSync(join(dir, "a")).length, seen.at(-1)]).toEqual([1000, 1000]);
  await expect(download("https://example.com/x", join(dir, "b"), () => {}, 2000, from)).rejects.toThrow("cut off");
  await expect(download("https://example.com/x", join(dir, "c"), () => {}, 0, (async () => new Response("", { status: 404 })) as unknown as typeof fetch)).rejects.toThrow("404");
});

test("Rex's own list of updates names the file, and only one beside it is fetched", () => {
  const feed = (url: string, length = "54969708") => '<item><enclosure url="' + url + '" length="' + length + '" type="x"/></item><item><enclosure url="https://old" length="1"/></item>', at = "https://blob.superlogical.com/public/rex-app/stable-arm64/";
  expect(newestRex(feed(at + "Rex-1.0.2-2522.dmg"))).toEqual({ url: at + "Rex-1.0.2-2522.dmg", size: 54969708 });
  for (const odd of ["https://example.com/Rex-1.dmg", at + "../x/Rex-1.dmg", at + "Rex-1.zip"]) expect(newestRex(feed(odd))).toBeUndefined();
  expect(newestRex("")).toBeUndefined();
});

test("files and checksums are named as their makers name them", () => {
  const s = "a".repeat(64);
  expect(RELEASES["lark-cli"].file("1.0.102", "darwin", "x64")).toBe("lark-cli-1.0.102-darwin-amd64.tar.gz");
  expect(RELEASES.dws.file("1.0.74", "win32", "x64")).toBe("dws-windows-amd64.zip");
  expect(RELEASES["stop-slop"].file("1.28.2", "darwin", "arm64")).toBe("stop-slop-aarch64-apple-darwin.tar.gz");
  expect(sumOf("b".repeat(64) + "  other\n" + s + " *mine\n", "mine")).toBe(s);
  expect(sumOf(s + "\n", "mine")).toBe(s);
  expect(sumOf("<html>", "mine")).toBeUndefined();
});

test("a session may bring Rex up once, never after a no, and not where it is there or cannot run", async () => {
  const out: string[] = [], go = (d = deps(), ...a: string[]) => { out.length = 0; return cmdRecommend(a, "en", new Recommended(d), (s) => { out.push(s); }, () => {}); };
  expect(await go(deps({ arch: "x64" }), "offer")).toBe(0);
  expect([out.length, mark]).toEqual([0, ""]); // nothing said, nothing noted
  await go(deps(), "offer");
  expect(out.join("\n")).toContain("shikigami recommend no");
  expect(mark).toBe("said");
  await go(deps(), "offer");
  expect(out).toEqual([]);
  await go(deps(), "no");
  expect(mark).toBe("no");
  expect(list()[0]).toMatchObject({ id: "rex", best: true, declined: true, state: "missing" }); // still to be had
  mark = ""; apps.add("Rex");
  await go(deps(), "offer");
  expect([out.length, ran.length, mark]).toEqual([0, 0, ""]);
});

test("after Rex is installed the command says what the user does next", async () => {
  const out: string[] = [];
  expect(await cmdRecommend(["install", "rex"], "en", new Recommended(deps()), (s) => { out.push(s); }, () => {})).toBe(0);
  expect(out.at(-1)).toContain("Remote Control");
});

test("a use from before its list is replaced before it installs anything", async () => {
  for (const [was, comes] of [["old", true], ["none", true], ["new", true], ["old", false]] as const) {
    let use: string = was;
    const said: string[] = [];
    const t = {
      use: () => (use === "none" ? null : async (args: readonly string[]) => { said.push(use + " " + args[0]); return { code: use === "old" ? 2 : 0, stdout: "", stderr: "" }; }),
      bring: async () => { said.push("bring"); if (comes) use = "new"; return comes; }, now: () => 0, wait: async () => {},
    };
    expect(await byUse("reminders-use", {}, t)).toBe(comes ? undefined : "download");
    expect(said).toEqual([...(was === "none" ? [] : [was + " catalog"]), ...(was === "new" ? [] : ["bring"]), ...(comes ? ["new install"] : [])]);
  }
});
