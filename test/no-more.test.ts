import { afterEach, beforeEach, expect, test } from "bun:test";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { askNick, nickAsks } from "../src/platforms/lark/card.ts";
import { heardLeft } from "../src/platforms/lark/no-more.ts";
import { metBeside, metIn, parted } from "../src/platforms/lark/people.ts";
import { People, peopleView } from "../src/platforms/lark/people-view.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

let desk: Desk;
beforeEach(() => {
  const api = new OncallApi();
  api.identity = () => { throw Error("Lark was asked"); };
  desk = new Desk(api, tempDir("no-more-") + "/oncall");
});
afterEach(() => desk.db.close());

test("what was refused is listed by name, and can be asked again", () => {
  const contacts = [{ key: "ou_a", app: "lark" as const, name: "林一" }, { key: "wechat:a", app: "wechat" as const, name: "林一" }];
  const p = new People(desk, () => contacts), list = () => peopleView(desk, contacts).declined;
  expect(list()).toEqual({ list: [], old: 0 });

  p.part("ou_a", "wechat:a");
  metBeside(desk, "wechat:1@chatroom", "群", [{ who: "wechat:b", name: "周二", last: 1 }]);
  const gone = p.drop("wechat:b");
  heardLeft(desk, { id: "h1", name: "吴三", by: "林一", hashes: ["x", "y"] });
  desk.set("heard-no", ["old", "x", "y"]);
  askNick(desk, "小三", ["ou_a"], 1);
  p.nick("", "小三");
  expect(list().list.map((x) => [x.id, x.name, x.other]).sort()).toEqual([
    ["gone:wechat:b", "周二", undefined], ["heard:h1", "吴三", "林一"], ["nick:小三", "小三", undefined], ["two:ou_a wechat:a", "林一", "林一"]]);
  expect(list().old).toBe(1); // only a hash was kept

  p.again("two:ou_a wechat:a");
  expect(parted(desk, "ou_a", "wechat:a")).toBeFalse();
  p.again("heard:h1");
  expect(desk.get<string[]>("heard-no")).toEqual(["old"]);
  p.again("nick:小三");
  expect(nickAsks(desk)[0]!.no).toBeUndefined();
  const back = p.again("gone:wechat:b");
  expect(list()).toEqual({ list: [], old: 1 });
  expect(() => p.again("gone:wechat:b")).toThrow();
  metBeside(desk, "wechat:1@chatroom", "群", [{ who: "wechat:b", name: "周二", last: 2 }]);
  expect(metIn(desk.db).map((m) => m.who)).toEqual(["wechat:b"]); // noted again

  expect(gone.undo).not.toBe(back.undo);
});

test("one from before names were kept is only counted", () => {
  desk.set("unlinked", [["ou_x", "wechat:x"]]);
  desk.set("doubts-no", { ou_y: "ou_z" });
  expect(peopleView(desk, []).declined).toEqual({ list: [], old: 2 });
});
