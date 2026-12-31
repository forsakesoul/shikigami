// What time somebody has: from the city, without a guess where the city does not tell.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { setTrait } from "../src/platforms/lark/card.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { peopleView } from "../src/platforms/lark/people-view.ts";
import { setApart } from "../src/platforms/lark/people.ts";
import { nightThere, nightText, thereOf, zoneOf } from "../src/platforms/lark/there.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const zone = process.env.TZ;
beforeEach(() => { process.env.TZ = "Asia/Tokyo"; });
afterEach(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });

test("the zone of a city, in the languages it is written in", () => {
  expect(["东京", "東京都", "Tokyo", "上海市", "伦敦", "New York", "nueva york", "São Paulo", "Sydney", "清迈", "シンガポール", "Mexico City"].map(zoneOf)).toEqual(["Asia/Tokyo", "Asia/Tokyo", "Asia/Tokyo", "Asia/Shanghai", "Europe/London", "America/New_York", "America/New_York", "America/Sao_Paulo", "Australia/Sydney", "Asia/Bangkok", "Asia/Singapore", "America/Mexico_City"]);
  expect(zoneOf("New York City")).toBe("America/New_York");
  for (const s of ["México", "美国", "USA", "Springfield", "老家", "", "GMT+8", "Santiago", "Paris, Texas"]) expect(zoneOf(s)).toBeUndefined();
});

test("two cities in two zones say nothing, and what the user said counts more than a reading", () => {
  const of = (text: string, sure = true) => ({ text, sure });
  expect(thereOf([of("上海"), of("Beijing")])).toEqual({ zone: "Asia/Shanghai" });
  expect(thereOf([of("上海"), of("伦敦")])).toBeUndefined();
  expect(thereOf([of("伦敦", false)])).toEqual({ zone: "Europe/London", guess: true });
  expect(thereOf([of("伦敦", false), of("上海")])).toEqual({ zone: "Asia/Shanghai" });
  expect(thereOf([of("上海"), of("老家")])).toBeUndefined();
  expect(thereOf([])).toBeUndefined();
});

test("night there, with summer time, and nothing where the clocks agree", () => {
  // Noon in Tokyo is 03:00 in London in winter and 04:00 in summer.
  expect(nightThere("Europe/London", Date.UTC(2026, 11, 23, 3))).toBe("03:00");
  expect(nightThere("Europe/London", Date.UTC(2026, 6, 23, 3))).toBe("04:00");
  expect(nightThere("Europe/London", Date.UTC(2026, 11, 23, 8))).toBeUndefined();
  expect(nightThere("Asia/Seoul", Date.UTC(2026, 11, 23, 15))).toBeUndefined();
});

test("the card gets the zone, for colleagues and for others", () => {
  const desk = new Desk(undefined, tempDir("there-"));
  setTrait(desk, "ou_lin", "Lin", "city", "伦敦");
  setApart(desk, "wechat:mei", "Mei", "city", "Sydney");
  const all = peopleView(desk, []).people;
  expect(all.find((p) => p.name === "Lin")?.zone).toBe("Europe/London");
  expect(all.find((p) => p.name === "Mei")?.zone).toBe("Australia/Sydney");
  expect(nightText(desk.db, "ou_lin", Date.UTC(2026, 11, 23, 3), "zh", Date.now())).toBe("对方那边是夜里 03:00。");
  expect(nightText(desk.db, "ou_nobody", Date.UTC(2026, 11, 23, 3), "zh", Date.now())).toBe("");
});
