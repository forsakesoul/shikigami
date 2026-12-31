import { expect, test } from "bun:test";
import { folk, folks } from "../src/platforms/lark/folks.ts";
import type { Shown } from "../src/platforms/lark/people-view.ts";

const part = (what: string, text: string, more = {}) => ({ what, text, sure: true, by: "said", ...more });
const known = (id: string, name: string, more: Record<string, unknown> = {}, parts: unknown[] = [], side: Record<string, unknown> = {}) => ({ id, name, degree: 1, accounts: [{ key: id, app: "lark", name, by: "main" }], sides: [{ circle: "work", app: "lark", key: id, name, parts, duties: [], tags: [{ id: "t1", text: "SECRET-tag", sure: true }], ...side }], ...more }) as unknown as Shown;
const full = known("ou_a", "Ada", {
  talk: { ring: 1, days: 9, long: 20, last: "2026-12-30" }, groups: 3, zone: "Europe/London",
  gist: { key: "ou_a", text: "SECRET-gist", by: "read" }, moments: [{ id: "m1", text: "SECRET-moment", quote: [{ text: "SECRET-line" }] }],
  contacts: [{ id: "c1", what: "phone", text: "SECRET-phone" }],
  own: [{ id: "o1", what: "birthday", text: "SECRET-birthday" }, { id: "o2", what: "company", text: "SECRET-company" }, { id: "o3", what: "habit", text: "no calls", sure: true, by: "own", app: "lark", at: "2026-12-30T00:00:00Z", quote: [{ text: "SECRET-quote" }], where: "SECRET-room" }],
  rooms: [{ chat: "SECRET-chat", name: "SECRET-group" }], future: "SECRET-later",
}, [part("title", "Designer"), part("call", "Addie"), part("team", "Web"), part("care", "SECRET-care"), part("later", "SECRET-part"), part("relation", "friend", { why: { days: ["SECRET-day"], signs: [] }, also: ["SECRET-also"] })]);

test("a phone gets only what is listed for it", () => {
  const list = JSON.stringify(folks([full], "", "", 0)), card = JSON.stringify(folk([full], "ou_a"));
  expect(list).not.toContain("SECRET");
  expect(card).not.toContain("SECRET");
  expect(list).not.toContain("no calls");
  expect(card).toContain("no calls");
  expect(folk([full], "ou_a")).toMatchObject({ more: true, person: { id: "ou_a", zone: "Europe/London", talk: { ring: 1 } } });
  expect(folk([known("ou_b", "Bob")], "ou_b")).not.toHaveProperty("more");
  expect(folk([full], "ou_x")).toBeUndefined();
});

test("somebody is found by what the phone may show, and by nothing else", () => {
  for (const q of ["ada", " ADD", "design", "web"]) expect(folks([full], q, "", 0).total).toBe(1);
  for (const q of ["secret", "secret-phone", "birthday"]) expect(folks([full], q, "", 0).total).toBe(0);
});

test("the list comes in pages, those talked with most first and who left last", () => {
  const many = Array.from({ length: 120 }, (_, i) => known("p" + i, "P" + i));
  const all = [known("gone", "Gone", { left: "2026-12-01", talk: { ring: 1, days: 30, long: 60 } }), ...many, full];
  const first = folks(all, "", "", 0);
  expect(first.total).toBe(122);
  expect(first.people).toHaveLength(50);
  expect(first.people[0]!.id).toBe("ou_a");
  const ids = [0, 50, 100].flatMap((n) => folks(all, "", "", n).people.map((p) => p.id));
  expect(new Set(ids).size).toBe(122);
  expect(ids.at(-1)).toBe("gone");
  for (const from of [-1, NaN, 1.5]) expect(folks(all, "", "", from).people[0]!.id).toBe("ou_a");
});

test("private life is narrowed to itself, without those in no circle yet", () => {
  const all = [full, known("wechat:a", "Lee", {}, [], { circle: "life", app: "wechat" }), known("wechat:b", "Kim", {}, [], { circle: "life", app: "wechat", unsorted: true })];
  expect(folks(all, "", "life", 0).people.map((p) => p.name)).toEqual(["Lee"]);
  expect(folks(all, "", "work", 0).people.map((p) => p.name)).toEqual(["Ada"]);
  expect(folks(all, "", "", 0).total).toBe(3);
});
