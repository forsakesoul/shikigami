import { afterEach, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allowed, facesDir, facesOf, forgetFaces, kind, lookAtFaces, type Source } from "../src/platforms/lark/faces.ts";

const DAY = 864e5, PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 1, 2, 3]), URL_A = "https://pan16.larksuitecdn.com/a.webp?x=1";
let dir = "", desk: { db: Database; get<T>(k: string): T | undefined; set(k: string, v: unknown): void };
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "faces-"));
  const db = new Database(join(dir, "desk.sqlite"));
  db.run("create table local (k text primary key, v text)");
  desk = { db, get: (k) => { const r = db.query("select v from local where k=?").get(k) as { v: string } | null; return r ? JSON.parse(r.v) : undefined; }, set: (k, v) => { db.run("insert or replace into local values (?,?)", [k, JSON.stringify(v)]); } };
});
afterEach(() => { desk.db.close(); rmSync(dir, { recursive: true, force: true }); });

function world() {
  const w = { now: 1e12, on: true, calls: [] as string[], fetched: [] as string[], body: PNG as Uint8Array, api: (args: string[]): unknown => (args[1] === "+get-user" ? { user: { avatar_middle: "https://s16-imfile-sg.feishucdn.com/me" } } : args[1] === "+chat-list" ? { chats: [{ chat_id: "oc_1", avatar: "https://s16-imfile-sg.feishucdn.com/g" }] } : { users: [{ open_id: "ou_other", avatar: { avatar_240: "https://evil.feishucdn.com/wrong" } }, { open_id: "ou_a", avatar: { avatar_240: URL_A } }] }) };
  const src: Source = {
    now: () => w.now, on: () => w.on, rest: async () => {},
    api: async (...args) => { w.calls.push(args[1]!); return w.api(args); },
    fetch: (async (url: string, init: RequestInit) => { expect(init.redirect).toBe("error"); w.fetched.push(url); return new Response(w.body as unknown as BodyInit); }) as unknown as typeof fetch,
  };
  return { w, src };
}
const A = { key: "ou_a", name: "林知夏" }, FAN = { key: "douyin:@fan", name: "云上", url: "https://p3-pc.douyinpic.com/f.jpeg" };

test("only the platforms' own servers", () => {
  for (const u of [URL_A, FAN.url, "https://wx.qlogo.cn/a", "https://mmhead.c2c.wechat.com/a", "https://mmhead.hk.wechat.com/a", "https://wework.qpic.cn/a"]) expect(allowed(u)).toBe(true);
  for (const u of ["http://p3.douyinpic.com/a", "https://douyinpic.com.evil.test/a", "https://notdouyinpic.com/a", "https://c2c.wechat.com/a", "https://x.wework.qpic.cn/a", "https://p3.douyinpic.com:8443/a", "https://me:pw@p3.douyinpic.com/a", "file:///etc/passwd", "", undefined]) expect(allowed(u)).toBe(false);
});
test("a picture by what is in it", () => {
  expect(kind(PNG)).toBe("png");
  expect(kind(new TextEncoder().encode("<svg onload=1>"))).toBeUndefined();
});
test("kept for a week, taken by the ID and not by the name, for the user only", async () => {
  const { w, src } = world();
  expect(await lookAtFaces(desk, src, [A, FAN], ["oc_1"])).toBe(true);
  expect(Object.keys(facesOf(desk)).sort()).toEqual(["chat:oc_1", "douyin:@fan", "me", "ou_a"]);
  expect(w.fetched).toContain(URL_A);
  expect(w.fetched).not.toContain("https://evil.feishucdn.com/wrong");
  expect(statSync(facesDir(desk)).mode & 0o777).toBe(0o700);
  for (const f of readdirSync(facesDir(desk))) { expect(f).toMatch(/^[0-9a-f]{32}\.png$/); expect(statSync(join(facesDir(desk), f)).mode & 0o777).toBe(0o600); }
  const before = w.calls.length + w.fetched.length;
  w.now += DAY;
  expect(await lookAtFaces(desk, src, [A, FAN], ["oc_1"])).toBe(false);
  expect(w.calls.length + w.fetched.length).toBe(before);
  w.now += 7 * DAY;
  await lookAtFaces(desk, src, [A, FAN], ["oc_1"]);
  expect(w.fetched.length).toBe(8);
});
test("no picture, or none that is one: the next try is after a day, then after a week", async () => {
  const { w, src } = world();
  w.body = new TextEncoder().encode("<html>");
  const tries = () => w.fetched.filter((u) => u === FAN.url).length;
  for (const [later, n] of [[0, 1], [DAY / 2, 1], [DAY / 2, 2], [3 * DAY, 2], [4 * DAY, 3]] as const) { w.now += later; await lookAtFaces(desk, src, [FAN], []); expect(tries()).toBe(n); }
  expect(facesOf(desk)).toEqual({});
  w.body = new Uint8Array(600 * 1024).fill(0xff);
  w.now += 8 * DAY;
  await lookAtFaces(desk, src, [FAN], []);
  expect(facesOf(desk)).toEqual({});
});
test("Lark does not let us: not asked again for a day, the others go on", async () => {
  const { w, src } = world();
  w.api = () => { throw Error("missing scope"); };
  await lookAtFaces(desk, src, [A, { key: "ou_b", name: "顾北辰" }, FAN], ["oc_1"]);
  expect(w.calls).toEqual(["+get-user"]);
  expect(Object.keys(facesOf(desk))).toEqual(["douyin:@fan"]);
});
test("all at once the first time, renewed a few at a time, and gone with the page", async () => {
  const { w, src } = world(), many = Array.from({ length: 30 }, (_, i) => ({ key: "douyin:@" + i, name: "n" + i, url: FAN.url + "?" + i }));
  await lookAtFaces(desk, src, many, []);
  expect(w.fetched.length).toBe(31);
  w.now += 8 * DAY;
  await lookAtFaces(desk, src, many, []);
  expect(w.fetched.length).toBe(42);
  await lookAtFaces(desk, src, [], []);
  expect(Object.keys(facesOf(desk))).toEqual(["me"]);
  expect(readdirSync(facesDir(desk)).length).toBe(1);
});
test("off, or forgotten in the middle: nothing is kept", async () => {
  const { w, src } = world();
  w.on = false;
  await lookAtFaces(desk, src, [FAN], []);
  expect(w.calls.length + w.fetched.length).toBe(0);
  w.on = true;
  await lookAtFaces(desk, src, [FAN], []);
  expect(Object.keys(facesOf(desk)).length).toBe(2);
  forgetFaces(desk as never);
  expect(facesOf(desk)).toEqual({});
  expect(existsSync(facesDir(desk))).toBe(false);
  const slow: Source = { ...src, fetch: (async () => { w.on = false; return new Response(PNG as unknown as BodyInit); }) as unknown as typeof fetch };
  await lookAtFaces(desk, slow, [FAN], []);
  expect(facesOf(desk)).toEqual({});
});
test("WeChat: read once for all, only those who show, and an older wechat-use is asked again later", async () => {
  const { w, src } = world(), LIN = { key: "wechat:wxid_lin", name: "林秋" }, asked: string[][] = [];
  let at: Map<string, string> | undefined;
  const with_ = { ...src, wechat: async (ids: ReadonlySet<string>) => { asked.push([...ids]); return at; } };
  await lookAtFaces(desk, with_, [LIN, { key: "wechat:@name", name: "只有名字" }], ["9@chatroom"]);
  expect(asked).toEqual([["wxid_lin", "9@chatroom"]]);
  await lookAtFaces(desk, with_, [LIN], ["9@chatroom"]);
  expect(asked).toHaveLength(1);
  w.now += DAY;
  at = new Map([["wxid_lin", "http://wx.qlogo.cn/mmhead/a/0"], ["9@chatroom", "https://elsewhere.test/g"]]);
  await lookAtFaces(desk, with_, [LIN], ["9@chatroom"]);
  expect(w.fetched).toContain("https://wx.qlogo.cn/mmhead/a/0");
  expect(w.fetched.some((u) => u.includes("elsewhere"))).toBeFalse();
  expect(Object.keys(facesOf(desk)).sort()).toEqual(["me", "wechat:wxid_lin"]);
});
test("a stumble of Lark is over soon", async () => {
  const { w, src } = world(), well = w.api;
  w.api = () => { throw Error("+get-user failed timeout"); };
  await lookAtFaces(desk, src, [A], []);
  w.api = well;
  w.now += 11 * 60_000;
  await lookAtFaces(desk, src, [A], []);
  expect(Object.keys(facesOf(desk)).sort()).toEqual(["me", "ou_a"]);
});
