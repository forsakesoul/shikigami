// The review of a year. Every name is made up.
import { expect, test } from "bun:test";
import { Ledger, startOf, type Matter, type Report } from "../src/daily.ts";
import { reviewAt, yearOf } from "../src/year.ts";
import { usedOf } from "../src/platforms/oncall-daily.ts";
import { homedir } from "node:os";

const NOW = new Date(2026, 11, 29, 9, 0).getTime();
const matter = (id: string, who: string, more: Partial<Matter> = {}): Matter => ({ id, title: "T", outcome: "", state: "done", who, name: who.toUpperCase(), group: false, others: [], app: "lark", chat: "c", where: "", from: 0, to: 0, sent: 1, session: "", sessionName: "", life: false, ...more });
const report = (day: string, matters: Matter[], decided = 0): Report => ({ day, made: NOW, headline: "", matters, open: [], tries: 1, decided: Array.from({ length: decided }, () => ({ text: "x", how: "yes" as const, at: 0, session: "", name: "" })) });
const sent = (l: Ledger, id: string, at: number) => l.record([{ app: "lark", chat: "c", where: "", direct: true, id, at, who: "a", name: "A", text: "x", mine: true, agent: true }]);

test("a year: a matter of several days counts once, and only people from work are in it", () => {
  const l = new Ledger(":memory:"), at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).getTime();
  l.setMark("first", "2026-12-22");
  l.put(report("2025-12-30", [matter("old", "a")], 5));
  l.put(report("2026-12-23", [matter("1", "a"), matter("2", "b", { others: [{ who: "a2", name: "A" }] }), matter("3", "", { name: "" })], 1));
  l.put(report("2026-12-24", [matter("4", "a", { first: "1" }), matter("5", "g", { group: true }), matter("6", "mum", { life: true }), matter("7", "mum")], 2));
  sent(l, "1", at(23, 23, 50)); sent(l, "2", at(25, 2, 47)); sent(l, "3", at(26, 4, 1));
  const y = yearOf(l, 2026, NOW, (k) => (k === "a2" ? "a" : k), (k) => k !== "mum", []);
  expect(y).toEqual({ year: 2026, from: "2026-12-22", to: "2026-12-29", matters: 5, people: 2, top: [{ name: "A", n: 2 }, { name: "B", n: 1 }], days: { "2026-12-23": 3, "2026-12-24": 3 }, busiest: { day: "2026-12-23", n: 3 }, latest: at(25, 2, 47), sent: 3, answered: 3 });
});

test("sessions are counted from their own first day, and only those of that year", () => {
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
  const y = yearOf(new Ledger(":memory:"), 2026, NOW, (k) => k, () => true, [{ at: at(2025, 12, 30), project: "old" }, { at: at(2026, 7, 17), project: "starmap" }, { at: at(2026, 7, 18, 3), project: "starmap" }, { at: at(2026, 12, 1), project: "" }, { at: at(2026, 12, 2), project: "tide" }]);
  expect(y.sessions).toEqual({ from: "2026-07-17", count: 4, projects: 2, top: [{ name: "starmap", n: 2 }, { name: "tide", n: 1 }], months: [0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2], latest: at(2026, 7, 18, 3) });
  expect([y.matters, y.busiest, y.latest]).toEqual([0, undefined, undefined]);
});

test("the review is there from late December on, and in January", () => {
  const days = ["2026-12-22", "2026-12-28", "2027-01-02"];
  expect([reviewAt("2026-12-19", "2026-12-19", days), reviewAt("2026-12-28", "2026-12-29", days), reviewAt("2027-01-02", "2027-01-03", days), reviewAt("2027-02-02", "2027-02-03", days), reviewAt("2026-12-22", "2027-06-01", days), reviewAt("2026-12-28", "2026-12-29", [])]).toEqual([0, 2026, 2026, 0, 2026, 0]);
  expect(startOf("2027-01-01")).toBeGreaterThan(NOW);
});

test("the home directory and temporary ones are no project", () => {
  const past = (dir: string, worth = true) => ({ id: "1", agent: "claude", title: "", dir, last: 1, pinned: false, worth }) as never;
  expect(usedOf({ list: () => [past(homedir()), past("/private/tmp/x"), past(""), past("/nowhere/starmap"), past("/nowhere/no", false)] })).toEqual([{ at: 1, project: "" }, { at: 1, project: "" }, { at: 1, project: "" }, { at: 1, project: "starmap" }]);
});
