// Matters and what belongs to them. Every name, id and text here is invented.
import { expect, test } from "bun:test";
import type { Matter, Report } from "../src/daily.ts";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Matters, pieces, type Agreed, type Folk, type Page, type Sources } from "../src/matters.ts";
import cases from "./matters-cases.json";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const T = new Date(2026, 11, 26, 12).getTime(), DAY = 86_400_000;
const matter = (id: string, title: string, outcome: string, more: Partial<Matter> = {}): Matter => ({ id, title, outcome, state: "done", who: "", name: "", group: false, others: [], app: "", chat: "", where: "", from: T, to: T + 3_600_000, sent: 0, session: "", sessionName: "", life: false, ...more });
const report = (day: string, ...matters: Matter[]): Report => ({ day, made: T, headline: "", matters, decided: [], open: [], tries: 1 });
const GU: Folk = { key: "ou_gu", keys: ["ou_gu", "wechat:wx_gu"], name: "顾言", names: ["老顾"], about: "支付渠道" };
function setup(reports: Report[], people: Folk[] = [], notes: Page[] = [], talk: Record<string, string> = {}, dates: Agreed[] = []) {
  const at = { reports, people, notes, talk, dates };
  const sources: Sources = {
    reports: () => at.reports, people: () => at.people, notes: () => at.notes, dates: () => at.dates,
    sessions: () => Object.keys(at.talk).map((a) => ({ id: a, address: a, title: a, dir: "/x", last: T })),
    said: (q) => new Map(Object.entries(at.talk).map(([a, body]) => { const has = new Set(pieces(body)); return [a, q.filter((p) => has.has(p)).length]; })),
    mentions: (a, text) => (at.talk[a] ?? "").includes(text),
  };
  const m = new Matters(":memory:", sources);
  m.sync(T);
  return { m, at, again: () => m.sync(T, 0) };
}
const refund = () => [
  report("2026-12-26", matter("a1", "退款超时", "渠道响应慢", { state: "open", who: "ou_gu", name: "顾言", app: "lark", chat: "oc_pay", where: "支付联调群", session: "claude-1", sessionName: "退款接口" })),
  report("2026-12-28", matter("b2", "退款超时处理", "超时改成 30 秒，失败重试两次", { first: "a1", from: T + 2 * DAY, to: T + 2 * DAY, others: [{ who: "wechat:wx_gu", name: "老顾" }], session: "claude-1", sessionName: "退款接口" })),
];

test("days of one matter are one, with whom and where, and how it ended last", () => {
  const { m } = setup(refund(), [GU]);
  expect(m.list()).toMatchObject([{ id: "a1", title: "退款超时", outcome: "超时改成 30 秒，失败重试两次", state: "done", from: T, to: T + 2 * DAY }]);
  expect(m.steps("a1").map((s) => s.text)).toEqual(["渠道响应慢", "超时改成 30 秒，失败重试两次"]);
  expect(m.links("a1").map((l) => l.kind + " " + l.ref + " " + l.why).sort()).toEqual(["chat lark:oc_pay asked", "person ou_gu with", "person wechat:wx_gu named", "session claude-1 worked"]);
  // One person with two accounts.
  expect(m.list("wechat:wx_gu").map((t) => t.id)).toEqual(["a1"]);
  expect(m.list("ou_nobody")).toEqual([]);
});
test("what the user cuts, renames or forgets stays so when the reports change", () => {
  const { m, at, again } = setup(refund(), [GU]);
  expect([m.rename("a1", "退款接口超时"), m.unlink("a1", "chat", "lark:oc_pay"), m.unlink("a1", "chat", "lark:oc_pay")]).toEqual([true, true, false]);
  at.reports = [...refund(), report("2026-12-29", matter("c3", "退款超时", "上线了", { first: "a1", to: T + 3 * DAY, app: "lark", chat: "oc_pay" }), matter("d4", "搬办公室", "一月搬"))];
  again();
  expect(m.get("a1")).toMatchObject({ title: "退款接口超时", renamed: true, outcome: "上线了" });
  expect(m.links("a1").some((l) => l.kind === "chat")).toBeFalse();
  expect(m.forget("a1")).toBeTrue();
  at.reports = at.reports.map((r) => ({ ...r, matters: r.matters.map((x) => ({ ...x, outcome: x.outcome + "。" })) }));
  again();
  expect(m.list().map((t) => t.id)).toEqual(["d4"]);
  expect(m.search("退款超时")).toEqual([]);
  expect(JSON.stringify(m.db.query("select * from gone").all())).not.toContain("a1");
});
test("a note belongs to a matter when its session wrote the path and it is about the same; not by words alone", () => {
  const note = (path: string, title: string, text: string): Page => ({ path, title, text, at: T });
  const { m, at, again } = setup(refund(), [], [note("work/pay.md", "退款", "退款超时：失败重试两次"), note("work/other.md", "退款超时旧笔记", "退款超时"), note("work/nas.md", "NAS", "备份")], { "claude-1": "写进 work/pay.md 和 work/nas.md 了" });
  expect(m.links("a1").filter((l) => l.kind === "note").map((l) => l.ref)).toEqual(["work/pay.md"]);
  at.notes = [];
  again();
  expect(m.links("a1").some((l) => l.kind === "note")).toBeFalse();
  expect(m.search("失败重试").map((h) => h.kind)).toEqual(["matter"]);
});
test("somebody is found by any of their names, and is gone from the search once they are forgotten", () => {
  const { m, at, again } = setup(refund(), [GU]);
  expect(m.search("老顾").map((h) => h.kind + " " + h.ref)).toContain("person ou_gu");
  at.people = [];
  again();
  expect(m.search("老顾").some((h) => h.kind === "person")).toBeFalse();
});
test("no password is indexed or shown", () => {
  const { m } = setup([], [], [{ path: "home/nas.md", title: "NAS", text: "放在客厅柜子里\n密码：sunflower\n备份每周一次", at: T }]);
  expect(m.search("sunflower")).toEqual([]);
  expect(m.search("备份每周")).toMatchObject([{ kind: "note", line: "备份每周一次" }]);
  expect(JSON.stringify(m.db.query("select * from words").all())).not.toContain("sunflower");
  expect(JSON.stringify(m.search("NAS 密码"))).not.toContain("sunflower");
});
test("a session is found by what was said in it", () => {
  const { m } = setup([], [], [], { "claude-1": "把超时从 10 秒改成 30 秒", "claude-2": "换图标" });
  expect(m.search("超时 改成 30 秒")).toMatchObject([{ kind: "session", ref: "claude-1" }]);
});
test("the questions people ask: the right matter comes up, and nothing where there is none", () => {
  const { m } = setup([report("2026-12-26", ...cases.docs.map(([id, title, text]) => matter(id!, title!, text!)))]);
  let first = 0, three = 0, silent = 0, sure = 0;
  const missed: string[] = [];
  for (const [q, want] of cases.qs as [string, string][]) {
    const hits = m.search(q), got = hits.map((h) => h.ref);
    if (want === "") { if (hits.every((h) => h.weak)) silent++; else missed.push(q + " -> " + got.join()); continue; }
    if (!hits[0]?.weak && got[0] === want) sure++;
    if (got[0] === want) first++;
    if (got.slice(0, 3).includes(want)) three++; else missed.push(q);
  }
  if (process.env.SHOW_MISSED) console.log({ first, three, silent, sure, missed });
  expect(first).toBeGreaterThanOrEqual(33);
  expect(sure).toBeGreaterThanOrEqual(28);
  expect(silent).toBe(6);
});
test("a matter that got a new name is found by the old one and the new one", () => {
  const { m } = setup(refund(), [GU]);
  m.rename("a1", "渠道对接");
  for (const q of ["渠道对接怎么样了", "退款超时最后怎么定的"]) expect(m.search(q)[0]).toMatchObject({ kind: "matter", ref: "a1", title: "渠道对接" });
});

const date = (id: string, title: string, more: Partial<Agreed> = {}): Agreed => ({ id, title, line: "2026-12-30 · 支付联调群", app: "lark", chat: "lark:oc_pay", at: T + DAY, ...more });
test("a date belongs to the matter it is about, whichever chat it was agreed in", () => {
  const { m, at, again } = setup(refund(), [GU], [], {}, [date("p1", "退款超时上线"), date("p2", "吃饭"), date("p3", "退款超时上线", { chat: "slack:C0OTHER", app: "slack" }), date("p5", "退款评审会", { chat: "slack:C0OTHER" }), date("p4", "退款超时上线", { at: T - 60 * DAY })]);
  const linked = () => m.links("a1").filter((l) => l.kind === "date").map((l) => l.ref + " " + l.why).sort();
  expect(linked()).toEqual(["p1 agreed", "p3 about"]);
  expect(m.search("吃饭")).toMatchObject([{ kind: "date", ref: "p2", line: "2026-12-30 · 支付联调群" }]);
  // Put off, it is still one; cut, it does not come back; called off, it is not found.
  at.dates = at.dates.map((d) => ({ ...d, line: "2027-01-08" }));
  again();
  expect(linked()).toEqual(["p1 agreed", "p3 about"]);
  m.unlink("a1", "date", "p1"); m.unlink("a1", "date", "p3");
  at.dates = at.dates.map((d) => ({ ...d, line: "2027-01-09" }));
  again();
  expect(linked()).toEqual([]);
  at.dates = [];
  again();
  expect(m.search("吃饭")).toEqual([]);
});
test("dates from another chat: the right matter among many, and none for a word that fits everywhere", () => {
  const far = { chat: "dingtalk:cid_far", app: "dingtalk", at: T };
  const want: [string, string][] = [["数据库迁移上线", "db-move"], ["新办公室搬办公室", "office-move"], ["灰度发布 50%", "gray-release"], ["澄海合同续签", "contract"], ["Okta single sign-on", "sso"], ["Webhook retries go live", "webhook"], ["請求書の印刷 修正版", "insatsu"], ["Firma del contrato", "firma"],
    ["需求评审会", ""], ["接口评审会", ""], ["发布评审", ""], ["周末吃饭", ""], ["Release review", ""], ["Mail to the customers", ""], ["定例会議", "kaigi"], ["打ち合わせ", ""], ["Reunión con clientes", ""]];
  const { m } = setup([report("2026-12-26", ...cases.docs.map(([id, title, text]) => matter(id!, title!, text!)))], [], [], {}, want.map(([title], i) => date("p" + i, title, far)));
  const got = want.map(([title], i) => [title, m.list().filter((t) => m.links(t.id).some((l) => l.ref === "p" + i)).map((t) => t.id).join()] as [string, string]);
  expect(got).toEqual(want);
});
test("said by somebody who is in the matter, fewer of its words are enough, also from another chat app", () => {
  const near = { chat: "slack:D0GU", app: "slack", at: T };
  const dates = [date("p1", "退款接口联调", { ...near, who: "老顾" }), date("p2", "退款接口联调", near), date("p3", "吃饭", { ...near, who: "老顾" }), date("p4", "需求评审会", { ...near, who: "老顾" })];
  const { m, at, again } = setup([report("2026-12-26", matter("a1", "退款超时", "接口超时改成 30 秒", { who: "ou_gu", name: "顾言", app: "lark", chat: "oc_pay" }), matter("a2", "搬办公室", "一月搬"), matter("a3", "接口评审会", "改到周四", { who: "ou_gu", name: "顾言" }))], [GU], [], {}, dates);
  const linked = () => m.links("a1").filter((l) => l.kind === "date").map((l) => l.ref + " " + l.why);
  expect(linked()).toEqual(["p1 about"]);
  expect(m.links("a3").filter((l) => l.kind === "date")).toEqual([]); // both are reviews, of different things
  // Links made by the rule before this one are made anew after an update, though nothing changed.
  m.db.query("delete from link where kind='date'").run(); m.db.query("delete from marks where k='agree'").run();
  again();
  expect(linked()).toEqual(["p1 about"]);
  expect(at.dates.length).toBe(4);
});
test("what nothing was heard of for long goes below what goes on, and is not done", () => {
  const now = T + 20 * DAY, open = (id: string, days: number, more: Partial<Matter> = {}) => matter(id, "事情" + id, "在做", { state: "open", from: now - days * DAY, to: now - days * DAY, ...more });
  const list = [open("old", 8), open("new", 6), open("mine", 20, { state: "waits", waits: "me" }), open("dated", 12, { title: "退款超时" }), open("kept", 15), matter("done", "搬办公室", "搬完了", { to: now - 2 * DAY }), open("ages", 40, { state: "waits", waits: "me" })];
  const from: Sources = { reports: () => [report("2026-12-26", ...list)], people: () => [], notes: () => [], sessions: () => [], said: () => new Map(), mentions: () => false,
    dates: () => [date("p1", "退款超时上线", { at: now - DAY, until: now + DAY })], kept: () => new Map([["kept", now - DAY]]) };
  const m = new Matters(":memory:", from);
  m.sync(now);
  expect(m.ranked(undefined, now).map((t) => t.id + " " + t.state + (t.quiet ? " quiet" : ""))).toEqual(["done done", "new open", "dated open", "kept open", "mine waits", "old open quiet", "ages waits quiet"]);
  // Once the date is over, it is like the others.
  expect(m.ranked(undefined, now + 2 * DAY).find((t) => t.id === "dated")!.quiet).toBeTrue();
});
test("nothing of a forgotten matter is left in the files", () => {
  const path = join(tempDir("matters-"), "m.sqlite"), m = new Matters(path, { reports: () => [report("2026-12-26", matter("a1", "zebrafish migration", "quokka settled"))], people: () => [], notes: () => [], sessions: () => [], said: () => new Map(), mentions: () => false });
  m.sync(T);
  const all = () => ["", "-wal"].map((x) => (existsSync(path + x) ? readFileSync(path + x).toString("latin1") : "")).join("");
  expect(all()).toContain("quokka");
  m.forget("a1");
  expect(all()).not.toMatch(/quokka|zebrafish/);
  m.close();
});

import { around } from "../src/around.ts";
import type { Meeting } from "../src/meetings.ts";
test("recordings and task owners lead to each other only for an unambiguous name", () => {
  const people = [GU];
  const meetings: Meeting[] = [{id:"rec1",version:"1",title:"周会",at:T,exact:true,place:"",app:"wetype",read:T,
    items:[{kind:"task",id:"i",text:"发通知",who:"老顾",due:"",quote:"老顾发通知"}]}];
  const m = new Matters(":memory:", { reports:()=>[], people:()=>people, meetings:()=>meetings,
    notes:()=>[], sessions:()=>[], said:()=>new Map(), mentions:()=>false });
  m.sync(T);
  const list = () => around(m,"person",GU.key,T)?.near.map(n=>n.ref);
  expect(list()).toEqual(["rec1"]);
  expect(around(m,"recording","rec1",T)?.near[0]?.ref).toBe(GU.key);
  people.push({...GU,key:"other",keys:["other"]});
  m.sync(T,0);
  expect(list()).toEqual([]);
  people.pop(); meetings.pop(); m.sync(T,0);
  expect(list()).toEqual([]);
  m.close();
});

test("an explicitly named attendee leads to a related matter and its chat, not other chats",()=>{
  const meeting: Meeting={id:"m",version:"1",at:T,exact:true,title:"退款超时讨论",app:"wetype",place:"",read:T,items:[],attendees:["老顾"]};
  const source: Sources={reports:refund,people:()=>[GU],meetings:()=>[meeting],notes:()=>[],sessions:()=>[],said:()=>new Map(),mentions:()=>false};
  const m=new Matters(":memory:",source);
  try {
    m.sync(T);
    const map=()=>around(m,"recording","m",T)!;
    expect(map().near.find(n=>n.ref===GU.key)?.tie.why).toBe("attended");
    expect(map().near.some(n=>n.kind==="matter" && n.ref==="a1")).toBe(true);
    expect(map().far.some(n=>n.kind==="chat" && n.ref==="lark:oc_pay")).toBe(true);
    meeting.title="每周进展";m.sync(T,0);
    expect(map().near.some(n=>n.kind==="matter")).toBe(false);
    meeting.attendees=[];m.sync(T,0);
    expect(map().near).toEqual([]);
  } finally { m.close(); }
});

test("meeting follow-up orders local references without copying statements or assuming uncertain dates", () => {
  const item = { id: "d", kind: "decided" as const, text: "等十秒", quote: "private quote", who: "", due: "" };
  const meeting: Meeting = { id: "m", version: "1", at: T, exact: true, title: "退款超时讨论", app: "wetype", place: "", read: T, items: [item], attendees: ["老顾"] };
  const meetings = [meeting];
  const m = new Matters(":memory:", { reports: refund, people: () => [GU], meetings: () => meetings, notes: () => [], sessions: () => [], said: () => new Map(), mentions: () => false });
  const follow = () => { m.sync(T, 0); return m.followUp(m.get("a1")!); };
  try {
    expect(follow()).toMatchObject({ newer: "chat", sources: [{ kind: "chat", ref: "lark:oc_pay" }, { kind: "recording", ref: "m" }] });
    expect(JSON.stringify(follow())).not.toContain(item.quote);
    expect(JSON.stringify(follow())).not.toContain(item.text);
    meeting.at = T + DAY;
    expect(follow()).toMatchObject({ newer: "recording", sources: [{ ref: "m" }, { ref: "lark:oc_pay" }] });
    meeting.exact = false;
    expect(follow()?.newer).toBe("");
    meeting.exact = true;
    meeting.at = T + 3_600_000;
    expect(follow()?.newer).toBe("");
    meeting.at = T;
    meeting.items = [{ ...item, kind: "open" }];
    expect(follow()?.newer).toBe("");
    meeting.items = [{ ...item, text: "渠道响应慢" }];
    expect(follow()?.newer).toBe("");
    meeting.attendees = [];
    expect(follow()).toBeUndefined();
    meeting.attendees = ["老顾"];
    meetings.pop();
    expect(follow()).toBeUndefined();
  } finally { m.close(); }
});

test("only comparable and definite changes select the later source in local detail", () => {
  const item = { id: "a", kind: "decided" as const, text: "退款超时为 10 秒", quote: "private", who: "", due: "" };
  const meeting: Meeting = { id: "minutes:1", version: "1", at: T, exact: true, title: "退款超时讨论", app: "lark", place: "", read: T, items: [item], attendees: ["老顾"] };
  const compare = (text: string) => {
    const reports = refund();
    reports[0]!.matters[0]!.outcome = text;
    const m = new Matters(":memory:", { reports: () => reports, people: () => [GU], meetings: () => [meeting], notes: () => [], sessions: () => [], said: () => new Map(), mentions: () => false });
    try { m.sync(T); return m.followUp(m.get("a1")!); } finally { m.close(); }
  };
  expect(compare("退款超时改成30秒")).toMatchObject({ changed: true, newer: "chat" });
  meeting.at = T + DAY;
  expect(compare("退款超时改成30秒")).toMatchObject({ changed: true, newer: "recording", sources: [{ kind: "import" }, { kind: "chat" }] });
  for (const other of ["退款超时改成10秒", "退款超时改成30分钟", "付款超时改成30秒", "退款超时可能改成30秒", "退款超时改成30秒？"]) {
    expect(compare(other)?.changed).toBeUndefined();
  }
  for (const [past, recent] of [["退款超时没设为10秒","退款超时没设为30秒"],["退款超时费率为.5%","退款超时费率为.50%"],["Redis enabled","Redis 开启"],["timeout isn’t 10 seconds","timeout isn’t 20 seconds"]]) {
    item.text = past!;
    expect(compare(recent!)?.changed).toBeUndefined();
  }
  item.text = "退款超时为 10 秒";
  meeting.exact = false;
  expect(compare("退款超时改成30秒")?.changed).toBeUndefined();
});
