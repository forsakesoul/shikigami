// A direct Lark chat with several sessions, and a message that no rule gives to one of them.
import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Asker } from "../src/confined.ts";
import { larkMessages } from "../src/platforms/lark/i18n.ts";
import type { LarkMessage, LarkRun } from "../src/platforms/lark/chat.ts";
import { atWork } from "../src/platforms/lark/know.ts";
import { pass, passMessages } from "../src/platforms/lark/pass.ts";
import { mayHave, sortedCommand, sortLark } from "../src/platforms/lark/sorting.ts";
import { pickTopic, withReaders, type Room } from "../src/platforms/lark/topic.ts";
import { levelOf, setLevel, worksOn } from "../src/triage.ts";
import { pollOnce, readState, registerWatch, sortedTally, type Delivered } from "../src/wake.ts";
import { autoCleanupTempDirs, tempDir } from "./tmp";
autoCleanupTempDirs();

const ME = "ou_leo000001", MIA = "ou_mia000001", CHAT = "oc_direct0001", T0 = Math.floor(Date.now() / 60_000) * 60_000;
const SHOP = "claude-aaaa0001", BIRD = "claude-bbbb0002", OTTER = "claude-cccc0004";
const ROOMS: Room[] = [{ owner: SHOP, cwd: "/h/work/shopfront" }, { owner: BIRD, cwd: "/h/code/kingfisher" }, { owner: OTTER, cwd: "/h/code/riverotter" }];
const DOES: Record<string, string> = { [SHOP]: "the checkout page", [BIRD]: "exporting statements", [OTTER]: "mending the login page" };

/** The model names the session that works on `to`; the shop session follows the chat. */
function world(o: { work?: boolean; light?: boolean; waitMs?: number; rooms?: Room[] } = {}) {
  const root = tempDir("sorting-"), env = { OCS_HOME: join(root, "ocs"), SHIKIGAMI_HOME: join(root, "shikigami"), HOME: root }, chat: LarkMessage[] = [], woken: { owner: string; text: string }[] = [], asked: string[] = [];
  let clock = T0, codes: Delivered[] = [], live = o.rooms ?? ROOMS, answer: { to: string; after?: number } = { to: "none" };
  const run: LarkRun = async (args) => ({ code: 0, stderr: "", stdout: JSON.stringify({ ok: true, data: args[1] === "chats" ? { chat_mode: "p2p" }
    : { messages: args[1] === "+messages-mget" ? chat.filter((m) => args[args.indexOf("--message-ids") + 1]!.split(",").includes(m.message_id!)) : chat } }) });
  const ask: Asker = async (p) => {
    asked.push(p);
    if (answer.after) await Bun.sleep(answer.after);
    const n = p.split("\n").flatMap((l) => { try { const x = JSON.parse(l); return x.works_on === DOES[answer.to] && x.n ? [String(x.n)] : []; } catch { return []; } })[0];
    return { ok: true, text: JSON.stringify({ to: n ?? (DOES[answer.to] ? "unsure" : answer.to), why: "the export" }), ...(o.light === false ? {} : { light: true as const }) };
  };
  const put = (from: string, id: string, content: string, reply_to?: string) => { chat.push({ message_id: id, chat_id: CHAT, content, message_position: String(chat.length + 1), msg_type: "text", time: clock, sender: { id: from, name: from === ME ? "leo" : "mia", sender_type: "user" }, ...(reply_to ? { reply_to } : {}) } as unknown as LarkMessage); };
  return {
    env, woken, asked, codes: (l: Delivered[]) => { codes = l; }, rest: (ms: number) => { clock += ms; }, closes: (owner: string) => { live = live.filter((r) => r.owner !== owner); },
    says_: (to: string, after?: number) => { answer = { to, ...(after ? { after } : {}) }; },
    types: (id: string, text: string) => put(ME, id, text), says: (id: string, text: string, to?: string) => put(MIA, id, text, to),
    sends: (owner: string, id: string, text: string) => { put(ME, id, text); registerWatch({ id, chat: CHAT, as: "user", owner, ttlMs: 86_400_000, chatWide: false, sent: true, position: chat.length }, env, clock); },
    pass: (id: string, from: string, to: string) => pass(id, to, undefined, { env, run, self: ME, me: [from], live: async () => new Map(live.map((r) => [r.owner, r.owner])), deliver: async (owner, text) => { woken.push({ owner, text }); return 0; },
      follows: () => undefined, forget: () => () => {}, stopped: () => false, say: () => {}, T: passMessages("en") }),
    round: async () => {
      clock += 5_000;
      const before = woken.length;
      await pollOnce({ env, run, now: () => clock, log: () => {}, text: larkMessages("en"), selfIds: { user: ME, bot: "cli_app0001" }, roster: async () => new Map(live.map((r) => [r.owner, r.owner])),
        deliver: async (owner, text) => { const c = codes.length > 0 ? codes.shift()! : 0; if (c === 0) woken.push({ owner, text }); return c; },
        topic: async (m, typed, follower) => withReaders(pickTopic([m.content ?? "", typed.content ?? ""], follower, live, () => 0, {}, "/h"), typed.time as number, follower, live, {}, () => 0, clock),
        sort: (x) => sortLark(env, x, { rooms: async () => live, typed: () => 0, also: () => ({}), work: o.work !== false, now: clock, locale: "en", ask, waitMs: o.waitMs ?? 5_000,
          history: () => ({ doing: (owner: string) => ({ id: owner, title: "", dir: "", text: DOES[owner] ?? "", from: "summary" as const, at: clock, last: clock, stale: false }), statuses: () => [] }) }) });
      return woken.slice(before).map((w) => w.owner);
    },
  };
}
/** The shop session wrote first, then the user typed something that names no project. */
function begun(o?: Parameters<typeof world>[0]) {
  const w = world(o);
  w.sends(SHOP, "om_shop1", "please link your account again");
  w.types("om_hand1", "try once more");
  return w;
}

test("a rule that settles it is not asked about", async () => {
  const w = begun();
  w.says_(BIRD);
  w.says("om_m1", "kingfisher is fine", "om_hand1"); // named
  w.says("om_m2", "done", "om_shop1"); // quotes the shop session
  expect(await w.round()).toEqual([BIRD, SHOP]);
  expect(w.asked).toHaveLength(0);
});

test("the session that a model names gets the message, with the reason and the way back; what comes next goes along unasked", async () => {
  const w = begun();
  w.says_(BIRD);
  w.says("om_m1", "two columns are still missing", "om_hand1");
  expect(await w.round()).toEqual([BIRD]);
  expect(w.woken[0]!.text).toContain("the export"); expect(w.woken[0]!.text).toContain("lark pass om_m1 --to " + SHOP);
  expect(w.asked[0]).toContain("two columns"); expect(w.asked[0]).toContain('{"from":"session'); expect(w.asked[0]).not.toContain(BIRD);
  w.says("om_m2", "and the currency");
  expect(await w.round()).toEqual([BIRD]);
  expect(w.asked).toHaveLength(1);
  expect(sortedTally(readState(w.env))).toMatchObject({ asked: 1, gave: 1, right: 0 });
  w.sends(BIRD, "om_bird1", "fixed");
  expect(sortedTally(readState(w.env))).toMatchObject({ right: 1, passedOn: 0 });
  expect(JSON.stringify(readState(w.env).sorted)).not.toMatch(/column|export/); // no text is kept
});

test("none, unsure, the chat's own session and a failure leave everything as it was", async () => {
  for (const [to, is] of [["none", "none"], ["unsure", "unsure"], [SHOP, "session"]] as const) {
    const w = begun();
    w.says_(to);
    w.says("om_m1", "lunch?", "om_hand1");
    expect(await w.round()).toEqual([SHOP]);
    expect(readState(w.env).sorted!.om_m1).toMatchObject({ is, usual: SHOP });
    // Only its own session is in no doubt.
    expect(w.woken[0]!.text.includes("something the user typed there themselves")).toBe(to !== SHOP);
  }
});

test("without a word of the user another model than the small one only says whose it may be; the levels do as they say", async () => {
  for (const [light, level, owner, hint] of [[false, undefined, SHOP, true], [false, "auto", BIRD, false], [true, "hint", SHOP, true], [true, "off", SHOP, false]] as const) {
    const w = begun({ light });
    setLevel(w.env, level);
    w.says_(BIRD);
    w.says("om_m1", "two columns are still missing", "om_hand1");
    expect(await w.round()).toEqual([owner]);
    expect(w.woken[0]!.text.includes("may be for " + BIRD)).toBe(hint);
    expect(w.asked).toHaveLength(level === "off" ? 0 : 1);
  }
});

test("too late: the message goes the usual way at once, others of the round do not wait, and one line follows", async () => {
  const w = begun({ waitMs: 20 });
  w.says_(BIRD, 150);
  w.says("om_m1", "two columns are still missing", "om_hand1");
  w.says("om_m2", "and the currency", "om_hand1");
  expect(await w.round()).toEqual([SHOP, SHOP]);
  expect(w.asked).toHaveLength(1);
  expect(readState(w.env).sorted!.om_m1).toMatchObject({ is: "late" });
  await Bun.sleep(300);
  expect(w.woken).toHaveLength(3);
  expect(w.woken[2]).toMatchObject({ owner: SHOP }); expect(w.woken[2]!.text).toContain("lark pass om_m1 --to " + BIRD);
  expect(readState(w.env).sorted!.om_m1).toMatchObject({ is: "late", then: "session", to: BIRD });
});

test("too late and answered or passed on already: nothing follows", async () => {
  for (const settle of ["answers", "passes"] as const) {
    const w = begun({ waitMs: 20 });
    w.says_(BIRD, 200);
    w.says("om_m1", "two columns are still missing", "om_hand1");
    await w.round();
    if (settle === "answers") w.sends(SHOP, "om_shop2", "on it"); else await w.pass("om_m1", SHOP, OTTER);
    const n = w.woken.length;
    await Bun.sleep(350);
    expect(w.woken).toHaveLength(n);
  }
});

test("a wake that did not arrive is tried again without asking again", async () => {
  const w = begun();
  w.says_(BIRD); w.codes([null]);
  w.says("om_m1", "two columns are still missing", "om_hand1");
  expect(await w.round()).toEqual([]);
  expect(await w.round()).toEqual([BIRD]);
  expect(w.asked).toHaveLength(1);
});

test("passed on, it was wrong: that session is not named again for a while", async () => {
  const w = begun();
  w.says_(BIRD);
  w.says("om_m1", "it looks odd", "om_hand1");
  await w.round();
  await w.pass("om_m1", BIRD, OTTER);
  expect(sortedTally(readState(w.env))).toMatchObject({ gave: 1, right: 0, passedOn: 1 });
  w.rest(120_000); // it is passed on by the real clock
  w.sends(SHOP, "om_shop2", "anything else?"); // ends the talk that went on with the other one
  w.types("om_hand2", "tell me more");
  w.says("om_m2", "it still looks odd", "om_hand2");
  expect(await w.round()).toEqual([SHOP]);
  expect(w.asked).toHaveLength(2); expect(w.asked[1]).not.toContain(DOES[BIRD]!);
});

test("a private chat goes to no work session: not by the model, not by a name, and the model hears of none", async () => {
  const w = begun({ work: false });
  w.says_(BIRD);
  w.says("om_m1", "two columns are still missing", "om_hand1");
  expect(await w.round()).toEqual([SHOP]);
  expect(w.asked).toHaveLength(0); // one session left
  expect(mayHave(ROOMS, false, SHOP, { [OTTER]: 1 }).map((r) => r.owner)).toEqual([SHOP, OTTER]);
  expect(mayHave(ROOMS, true, SHOP, {})).toHaveLength(3);
});

test("whether a chat is work goes by its app and by where the user moved the person", () => {
  const env = { SHIKIGAMI_HOME: tempDir("sorting-circle-") }, path = join(env.SHIKIGAMI_HOME, "oncall", "desk.sqlite");
  expect([atWork(env, "lark", MIA), atWork(env, "wechat", "x"), atWork(env, "lark", undefined)]).toEqual([true, false, false]);
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.exec("create table local(k text primary key, v text)");
  expect(atWork(env, "lark", MIA)).toBe(true);
  db.run("insert into local values('circles',?)", [JSON.stringify({ [MIA]: "life" })]);
  expect(atWork(env, "lark", MIA)).toBe(false);
  db.exec("drop table local"); db.close();
  expect(atWork(env, "lark", MIA)).toBe(false); // cannot be read
});

test("another session wrote there too, and the message quotes nothing: asked; alone in the chat it is not", async () => {
  const w = world();
  w.sends(SHOP, "om_shop1", "please link your account again");
  w.says("om_m1", "which account?");
  expect(await w.round()).toEqual([SHOP]);
  expect(w.asked).toHaveLength(0);
  w.sends(BIRD, "om_bird1", "the export is ready");
  w.sends(SHOP, "om_shop2", "and the account?");
  w.says_(BIRD);
  w.says("om_m2", "two columns are missing");
  expect(await w.round()).toEqual([BIRD]);
  expect(w.asked).toHaveLength(1);
});

test("a session that closed meanwhile gets nothing", async () => {
  const w = begun();
  w.says_(BIRD); w.codes([null]);
  w.says("om_m1", "two columns are still missing", "om_hand1");
  await w.round();
  w.closes(BIRD);
  expect(await w.round()).toEqual([SHOP]);
  expect(readState(w.env).sorted!.om_m1!.gave).toBeUndefined();
});

test("what a session works on is the newest it said, not an old line that was typed", () => {
  const at = 1_000_000, d = (more: object) => ({ id: "a", title: "Statements", dir: "/w", text: "add the export", from: "prompt" as const, at, last: at, stale: false, ...more });
  const h = (doing: object, said: { text: string; at: number }[] = []) => ({ doing: () => d(doing), statuses: () => said.map((s) => ({ state: "done", ...s })) });
  expect(worksOn(h({}), "a", at)).toEqual({ title: "Statements", doing: "add the export" });
  expect(worksOn(h({}, [{ text: "fixing the currency column", at: at + 5 }]), "a", at)).toEqual({ title: "Statements", doing: "fixing the currency column; add the export" });
  expect(worksOn(h({ text: "go on" }, [{ text: "fixing the currency column", at: at - 5 }]), "a", at).doing).toBe("fixing the currency column");
  expect(worksOn(h({ text: "fixing it", from: "status", stale: true }, []), "a", at)).toEqual({ title: "Statements" });
  expect(worksOn(h({ text: "fixing it", from: "status" }, [{ text: "not looked for", at }]), "a", at).doing).toBe("fixing it");
  let fresh: unknown;
  worksOn({ doing: (_o, _n, f) => { fresh = f; return undefined; }, statuses: () => [] }, "a", at);
  expect(fresh).toBe(true);
});

test("the command shows the counts and sets the level", () => {
  const root = tempDir("sorting-cmd-"), env = { OCS_HOME: join(root, "ocs"), SHIKIGAMI_HOME: join(root, "s") };
  for (const l of ["zh", "en", "ja", "es"] as const) expect(sortedCommand(env, undefined, false, l)).toContain("0");
  expect(sortedCommand(env, "sometimes", false, "en")).toBeUndefined();
  expect(JSON.parse(sortedCommand(env, "hint", true, "en")!)).toMatchObject({ level: "hint", asked: 0 });
  expect(levelOf(env)).toBe("hint");
  sortedCommand(env, "default", true, "en");
  expect(levelOf(env)).toBeUndefined();
});
