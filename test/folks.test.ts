import { expect, test } from "bun:test";
import { folk, folks, ON_CARD } from "../src/platforms/lark/folks.ts";
import { privacyEn, privacyEs, privacyJa, privacyKo, privacyZh } from "../site/privacy.ts";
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

// Everything a card can have, as the policy of privacy names it: Chinese, English, Japanese, Spanish, Korean.
const NAMED: Record<string, [string, string, string, string, string]> = {
  call: ["你怎么称呼", "nicknames", "呼び名", "apodos", "부르는 이름"], mention: ["你怎么称呼", "nicknames", "呼び名", "apodos", "부르는 이름"],
  pron: ["代词", "pronoun", "代名詞", "pronombre", "대명사"], title: ["职位", "title", "役職", "cargo", "직함"], team: ["团队", "team", "チーム", "equipo", "팀"],
  boss: ["上级", "manager", "上司", "responsable", "상사"], city: ["城市", "city", "都市", "ciudad", "도시"], office: ["办公室", "office", "オフィス", "oficina", "사무실"],
  near: ["是否和你同一间", "whether it is yours too", "同じオフィスか", "si es también la tuya", "같은 사무실인지"], relation: ["跟你的关系", "your relation", "あなたとの関係", "vuestra relación", "나와의 관계"],
  met: ["怎么认识的", "how you met", "知り合ったきっかけ", "cómo os conocisteis", "알게 된 계기"], about: ["记的一句话", "line you noted", "書いたひとこと", "línea que anotaste", "적어 둔 한 줄"],
  tone: ["语气", "tone", "口調", "tono", "말투"], name: ["名字", "name", "名前", "nombre", "이름"], duties: ["负责什么", "duties", "担当", "de qué se encarga", "맡은 일"],
  talk: ["聊得多不多", "how much you talk", "やり取りの多さ", "cuánto habláis", "얼마나 자주"], groups: ["共同的群", "groups you share", "共通のグループ", "grupos compartís", "함께 있는 그룹"],
  own: ["习惯", "want to be written to", "連絡の希望", "prefiere que le escriban", "연락 방식"], zone: ["时区", "time zone", "タイムゾーン", "zona horaria", "시간대"], left: ["离职", "left the company", "退職", "dejó la empresa", "퇴사"],
};

test("the policy of privacy names everything that a phone gets about somebody", () => {
  const inside = ["id", "sides", "zoneGuess", "circle", "unsorted", "app", "key", "parts"]; // which account it is, and how sure
  const all = { ...full, left: "2026-12-01", zoneGuess: true, sides: [{ ...full.sides[0]!, unsorted: true, duties: [{ id: "d", text: "Ledger", sure: true }] }] } as Shown;
  const { person } = folk([all], "ou_a")!;
  const sent = new Set([...ON_CARD, ...Object.keys(person), ...person.sides.flatMap((s) => Object.keys(s))].filter((k) => !inside.includes(k)));
  expect([...sent].sort()).toEqual(Object.keys(NAMED).sort());
  const starts = ["你在手机上打开「人脉」", "When you open the people you know", "「人脈」を開くと", "Cuando abres Conocidos", "휴대폰에서 아는 사람 목록"];
  [privacyZh, privacyEn, privacyJa, privacyEs, privacyKo].forEach((policy, i) => {
    const line = (JSON.stringify(policy).split('","').find((x) => x.includes(starts[i]!)) ?? "").split(/传到手机|Impressions,|印象、|Las impresiones|인상,/)[0]!;
    for (const [what, words] of Object.entries(NAMED)) if (!line.includes(words[i]!)) throw new Error(`${what} is not in policy ${i}`);
  });
});

test("card details are opt-in, current and stripped of all supporting quotes", () => {
  const p = { ...full, contacts: [...(full.contacts ?? []),
    {what:"email",text:"ada@example.invalid",where:"PRIVATE",quote:[{text:"MESSAGE"}]},
    {what:"phone",text:"OLD",old:true}] } as Shown;
  const card=folk([p],p.id,true)!;
  expect(card.person).toMatchObject({ gist:{text:"SECRET-gist"},moments:[{text:"SECRET-moment"}],
    contacts:[{what:"phone",text:"SECRET-phone"},{what:"email",text:"ada@example.invalid"}] });
  expect(card.person.own?.some(x=>x.what==="birthday")).toBe(true);
  expect(JSON.stringify(card)).not.toMatch(/SECRET-(?:company|line|quote|room|chat|group|later)|PRIVATE|MESSAGE|OLD/);
  expect(JSON.stringify(folk([p],p.id))).not.toContain("SECRET");
  expect(JSON.stringify(folks([p],"","",0))).not.toContain("ada@example.invalid");
});

test("a source quote does not travel inside an impression summary",()=>{
  const p={...full,gist:{...full.gist!,text:"repeat the original line"},moments:[
    {...full.moments![0]!,text:"说过「这句留在电脑」"},
    {...full.moments![0]!,text:"repeat the original line",quote:[{mine:false,text:"repeat the original line"}]},
  ]};
  const got=folk([p],p.id,true);
  expect(JSON.stringify(got)).not.toMatch(/留在电脑|original line/);
});

test("impressions on the card show the calendar day without the original time or source", () => {
  const person = { ...full, moments: [{ ...full.moments![0]!, at: new Date(2026,11,3,1,4).toISOString() }] };
  expect(folk([person], person.id, true)!.person).toHaveProperty("moments", [{text:"SECRET-moment",sure:undefined,day:"2026-12-03"}]);
  expect(folk([person],person.id)!.person).not.toHaveProperty("moments");
});

test("the graph leaves infrequent group contacts in the list until searched for", () => {
  const all = [known("guest", "Ada", { seldom: true })];
  expect(folks(all, "", "", 0).people[0]?.seldom).toBe(true);
  expect(folks(all, "Ada", "", 0).people[0]).not.toHaveProperty("seldom");
});

test("graph groups use known relation kinds and team labels without the evidence", () => {
  const p = known("id", "Alex", {}, [part("relation", "Sibling", {kind:"family", why:{days:["private-day"]}}),
    part("title","Tester",{kind:"friend"}), part("team","Atlas"), part("relation","Other",{kind:"unlisted"})]);
  const list = folks([p],"","",0);
  const parts = list.people[0]!.sides[0]!.parts;
  expect(parts[0]).toHaveProperty("kind","family");
  expect(parts[1]).not.toHaveProperty("kind");
  expect(parts[2]!.text).toBe("Atlas");
  expect(parts[3]).not.toHaveProperty("kind");
  expect(JSON.stringify(list)).not.toContain("private-day");
});
