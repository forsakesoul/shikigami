import { afterEach, beforeEach, expect, test } from "bun:test";
import { OncallApi } from "../src/platforms/lark/oncall-api.ts";
import { Desk } from "../src/platforms/lark/oncall.ts";
import { background } from "../src/platforms/lark/know.ts";
import { cardLine, cardOf, traitsIn } from "../src/platforms/lark/card.ts";
import { People, peopleView, type Contact } from "../src/platforms/lark/people-view.ts";
import { org, type Node } from "../src/platforms/lark/org.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

// An invented company: 40 people in 6 teams and three levels. The user is m0. Two leaders have no leader's title, somebody
// who is no leader has one, and of two people the team is not known.
const TEAMS = ["海棠", "银杏", "白桦", "云杉", "山茶", "木槿"], TITLE = ["高级工程师", "后端负责人", "测试主管", "设计组长", "运维负责人", undefined];
type True = Node & { real?: string };
function company(): True[] {
  const all: True[] = [{ key: "top", name: "top", title: "总经理" }];
  TEAMS.forEach((team, i) => all.push({ key: "l" + i, name: "l" + i, team, title: TITLE[i], real: "top" }));
  for (let i = 0; i < 33; i++) all.push({ key: i === 0 ? "me" : "m" + i, name: "m" + i, team: i === 20 || i === 27 ? undefined : TEAMS[i % 6], title: i === 11 ? "前端负责人" : i % 4 === 0 ? "工程师" : undefined, real: "l" + (i % 6) });
  // Not in the order of the company.
  return all.map((n, i) => ({ n, at: (i * 17) % 40 })).sort((a, b) => a.at - b.at).map((x) => x.n);
}
const say = (all: True[], ...who: string[]) => all.map((n) => (who.includes(n.key) ? { ...n, boss: { to: n.real!, sure: true } } : n));
const FIVE = ["me", "m5", "m17", "l1", "l2"];

test("five answers are enough for the top and every leader, with at most one wrong", () => {
  const all = say(company(), ...FIVE), o = org(all, "me");
  expect(o.top).toBe("top");
  expect([...o.leads.keys()].sort()).toEqual(["l0", "l1", "l2", "l3", "l4", "l5"]);
  const wrong = [...o.guess].filter(([k, g]) => all.find((n) => n.key === k)!.real !== g.to);
  expect(wrong.length).toBeLessThanOrEqual(1);
  expect(o.guess.size).toBeGreaterThanOrEqual(31);
  // The question about most people comes first, and each is about at least two.
  expect(o.asks.map((a) => a.keys.length)).toEqual([...o.asks.map((a) => a.keys.length)].sort((a, b) => b - a));
  expect(o.asks.find((a) => a.team === undefined)?.keys.sort()).toEqual(["l0", "l3", "l4", "l5"]);
});
test("the right one is among the first three", () => {
  const share = (...who: string[]) => {
    const all = say(company(), ...who), of = all.filter((n) => n.real);
    // Each is asked as if nothing were known of them yet.
    const hit = of.filter((n) => org(all.map((x) => (x.key === n.key ? { ...x, boss: undefined } : x)), "me").likely.get(n.key)!.some((l) => l.to === n.real));
    return hit.length / of.length;
  };
  const shares = { nothing: share(), two: share("me", "l1"), five: share(...FIVE) };
  if (process.env.SHARES) console.log(shares);
  expect(shares.nothing).toBeGreaterThan(0.6);
  expect(shares.five).toBeGreaterThan(0.9);
});
const small = (...of: [string, string?, string?, string?][]): Node[] => of.map(([key, team, boss, title]) => ({ key, name: key, ...(team ? { team } : {}), ...(title ? { title } : {}), ...(boss ? { boss: { to: boss, sure: true } } : {}) }));
test("nothing is worked out: somebody of the team reports into another one", () => {
  expect(org(small(["x", "A"], ["a", "A", "x"], ["b", "A", "x"], ["c", "A", "y"], ["d", "A"], ["y", "B"]), "me").guess.size).toBe(0);
});
test("nothing is worked out: two look like the leader", () => {
  expect(org(small(["x", "A", undefined, "后端负责人"], ["y", "A", undefined, "测试主管"], ["a", "A"], ["b", "A"]), "me").guess.size).toBe(0);
});
test("nothing is worked out: a team of one", () => {
  const o = org(small(["x", "A", undefined, "后端负责人"], ["y", "B"], ["z"]), "me");
  expect([o.guess.size, o.leads.size, o.asks.length]).toEqual([0, 0, 0]);
});
test("nothing is worked out: the answers speak against each other", () => {
  expect(org(small(["x", "A"], ["y", "A"], ["a", "A", "x"], ["b", "A", "x"], ["c", "A", "y"], ["d", "A", "y"], ["e", "A"]), "me").guess.size).toBe(0);
  // Leaders who report to different people have no top in common.
  const o = org(small(["p"], ["q"], ["x", "A", "p", "后端负责人"], ["y", "B", "p", "测试主管"], ["z", "C", "q", "设计组长"], ["w", "D", undefined, "运维负责人"], ["a", "A"], ["b", "B"], ["c", "C"], ["d", "D"]), "me");
  expect([o.top, o.guess.get("w")]).toEqual([undefined, undefined]);
});
test("what was read counts more than a guess, and nobody ends up above themselves", () => {
  const all = small(["x", "A"], ["a", "A", "x"], ["b", "A", "x"], ["c", "A"], ["d", "A"]).map((n) => (n.key === "c" ? { ...n, boss: { to: "a", sure: false } } : n)), o = org(all, "me");
  expect(o.guess.has("c")).toBeFalse();
  expect(o.guess.get("d")).toEqual({ to: "x", by: "chart" });
  expect(o.guess.has("x")).toBeFalse();
  expect(o.likely.get("x")!.map((l) => l.to)).not.toContain("a");
});

let desk: Desk, contacts: Contact[], people: People;
const now = Date.parse("2026-12-28T04:00:00Z"), view = () => peopleView(desk, contacts, now, "zh"), boss = (k: string) => view().people.find((p) => p.id === k)!.sides[0]!.parts.find((p) => p.what === "boss");
beforeEach(() => {
  const api = new OncallApi("ou_me");
  api.identity = () => "ou_me";
  desk = new Desk(api, tempDir("org-"));
  contacts = ["x", "a", "b", "c", "d", "e"].map((k) => ({ key: "ou_" + k, app: "lark" as const, name: "人" + k }));
  people = new People(desk, () => contacts, () => now);
  people.set(contacts.map((c) => c.key), "team", "海棠");
});
afterEach(() => desk.db.close());
test("two answers fill the team on the page, and only there", () => {
  people.set(["ou_a", "ou_b"], "boss", "x", "ou_x");
  expect(boss("ou_c")).toMatchObject({ to: "ou_x", sure: false, by: "chart" });
  expect(view().org.asks).toEqual([{ boss: "ou_x", team: "海棠", keys: ["ou_c", "ou_d", "ou_e"] }]);
  const all = traitsIn(desk.db);
  expect(all.some((t) => t.who === "ou_c" && t.what === "boss")).toBeFalse();
  expect(cardLine(cardOf(all, "ou_c", now), [], "zh") + background(desk, new Set(["ou_c"]), now, "人c")).not.toContain("人x");
});
test("one yes for all of them, without those taken out, and one undo", () => {
  people.set(["ou_a", "ou_b"], "boss", "x", "ou_x");
  const { undo } = people.settle(["ou_c", "ou_d"], ["ou_e"], "ou_x");
  expect(boss("ou_c")).toMatchObject({ to: "ou_x", sure: true });
  expect(boss("ou_e")).toBeUndefined();
  expect(people.undo(undo)).toBeTrue();
  expect(view().org.asks[0]!.keys).toEqual(["ou_c", "ou_d", "ou_e"]);
});
test("a guess the user took away or changed does not come back", () => {
  people.set(["ou_a", "ou_b"], "boss", "x", "ou_x");
  people.set(["ou_c"], "boss", "");
  expect(boss("ou_c")).toBeUndefined();
  expect(boss("ou_e")).toBeDefined();
  people.set(["ou_d"], "boss", "a", "ou_a");
  people.set(["ou_d"], "boss", "");
  expect(boss("ou_d")).toBeUndefined();
  // As many against as for: nobody is guessed any more.
  expect(boss("ou_e")).toBeUndefined();
  // The user's own word is free to change again.
  people.set(["ou_c"], "boss", "x", "ou_x");
  expect(boss("ou_c")).toMatchObject({ to: "ou_x", sure: true });
});
