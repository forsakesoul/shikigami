// A code is made once the user is there, and is kept nowhere. All invented.
import { afterEach, beforeEach, expect, setSystemTime, spyOn, test } from "bun:test";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { items } from "../src/platforms/lark/board.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { decide, openAsks, pollAsks } from "../src/platforms/lark/oncall-ask.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { wait } from "../src/platforms/lark/wait.ts";
import { codeView } from "../src/platforms/lark/wait-code.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const S = "claude-aaaa0001", MIN = 60_000, SECRET = "PAIR-4471-XYZ";
const before = { ocs: process.env.OCS_HOME, home: process.env.SHIKIGAMI_HOME, lang: process.env.SHIKIGAMI_LANG };
let desk: Desk, woken: string[][], mine: object[], thumbs: object[], out: string[], said: { mockRestore(): void };
const run = (...args: string[]) => wait(desk, args, () => S, { dir: "/work/shop", live: async () => new Set([S]), read: async () => SECRET + "\n" });
const later = (ms: number) => { setSystemTime(new Date(Date.now() + ms)); return Date.now(); };
const id = () => items(desk)[0]!.id, one = () => openAsks(desk)[0]!, folder = () => join(process.env.SHIKIGAMI_HOME!, "oncall", "codes");
const files = () => (existsSync(folder()) ? readdirSync(folder()) : []);
beforeEach(() => {
  setSystemTime(new Date(2027, 0, 4, 10));
  process.env.OCS_HOME = tempDir("code-ocs-"); process.env.SHIKIGAMI_HOME = tempDir("code-home-"); process.env.SHIKIGAMI_LANG = "zh";
  woken = []; mine = []; thumbs = []; out = [];
  said = spyOn(console, "log").mockImplementation((...x: unknown[]) => { out.push(x.join(" ")); });
  const api = new OncallApi("ou_me"); api.identity = () => "ou_me"; api.self = async () => mine as never;
  api.get = async (...a: string[]) => (a[1] === "reactions" ? { items: thumbs } : { message_id: "om_ask1" });
  desk = new Desk(api, join(tempDir("code-"), "oncall"));
  desk.set("plan", { owner: "ou_me", epoch: "one", allSince: 0, targets: {}, excluded: [] }); desk.set("locale", "zh");
  desk.exec = async (...c) => { if (c[0] === "ocs") { woken.push(c); return '{"stored":true,"wake":"delivered","exit":0}'; } return ""; };
});
afterEach(() => {
  setSystemTime(); said.mockRestore(); desk.db.close();
  for (const [k, v] of [["OCS_HOME", before.ocs], ["SHIKIGAMI_HOME", before.home], ["SHIKIGAMI_LANG", before.lang]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});

test("it is made after the user says they are there, shown with its time, and gone afterwards", async () => {
  await run("绑定测试手机", "--for", "me", "--code", "--then", "等扫码");
  expect(run("code", id(), "--minutes", "5", "-")).rejects.toThrow("Not shown");
  expect(codeView(one())).toEqual({});
  decide(desk, one().id, "words", "tab", "A");
  expect(codeView(one())).toEqual({ making: true });
  await pollAsks(desk, later(MIN / 2)); await pollAsks(desk, later(MIN / 2));
  expect(woken).toHaveLength(1);
  await run("code", id(), "--minutes", "5", "--qr", "-");
  expect(codeView(one())).toMatchObject({ codeText: SECRET, codeQR: true });
  expect(statSync(join(folder(), files()[0]!)).mode & 0o777).toBe(0o600);
  const kept = JSON.stringify(desk.db.query("select * from local").all()) + out.join() + JSON.stringify(woken);
  expect(kept).not.toContain("4471");
  await pollAsks(desk, later(6 * MIN));
  expect([codeView(one()), files()]).toEqual([{}, []]);
  decide(desk, one().id, "words", "tab", "A"); // again
  await pollAsks(desk, later(MIN));
  expect(woken).toHaveLength(2);
  await run("code", id(), "--minutes", "5", "-");
  await run("done", id());
  expect([openAsks(desk), files()]).toEqual([[], []]);
});
test("one answer in the chat makes one code, also a thumb that stays there", async () => {
  await run("绑定测试手机", "--for", "me", "--code", "--then", "等扫码");
  await pollAsks(desk, later(4 * MIN));
  thumbs = [{ reaction_type: { emoji_type: "THUMBSUP" }, operator: { operator_id: "ou_me" } }];
  for (let i = 0; i < 4; i++) await pollAsks(desk, later(MIN));
  expect(woken).toHaveLength(1);
  await pollAsks(desk, later(20 * MIN));
  expect(woken).toHaveLength(1);
  mine = [{ message_id: "om_r", reply_to: "om_ask1", msg_type: "text", content: "A", sender: { id: "ou_me" } }];
  for (let i = 0; i < 4; i++) await pollAsks(desk, later(10 * MIN));
  expect(woken).toHaveLength(2);
});
test("not now ends it; wrong use says how", async () => {
  await run("绑定测试手机", "--for", "me", "--code", "--then", "等扫码");
  for (const bad of [["code", id(), "--minutes", "0", "-"], ["code", id(), "--minutes", "5", "4471"], ["x", "--for", "林知夏", "--code", "--then", "y"], ["done", id(), "--qr"]]) expect(run(...bad)).rejects.toThrow("oncall wait");
  decide(desk, one().id, "words", "tab", "B");
  await pollAsks(desk, later(MIN));
  expect(openAsks(desk)).toEqual([]);
  expect(woken[0]!.at(-1)).toContain("先不用");
});
