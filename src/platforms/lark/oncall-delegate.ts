// People who decide instead of the user: in one group, for one project, or everywhere (docs/oncall.md, "People who
// decide for you"). Set, changed and ended by the user alone, on the on-call tab or in the Mac app: perform() asks them
// first. A session can only suggest. Kept for the user's Lark login, like the people they trust.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Desk } from "./oncall.ts";
import type { Locale } from "../../i18n.ts";
import { projectKey } from "./duty.ts";
import { outside, projectOf, projects } from "./know.ts";
import { graveHits } from "./request.ts";
import { leftIn } from "./left.ts";
import { leaveNow, withLeave, type OwnLeave } from "./own-leave.ts";
import { dayKey } from "./away.ts";
import { splitChat } from "../wechat/accounts.ts";

export type Person = { id: string; name: string; /** The direct chat with them, in an app beside Lark. */ chat?: string };
/** `names`: the project's other names when the user agreed. One that a session adds later does not widen the setting. */
export type Scope = { kind: "group"; chat: string; title: string; /** The direct chat with the person `title` names. */ direct?: true } | { kind: "project"; project: string; names: string[] } | { kind: "all" };
/** The first of the people is asked first where they are asked one by one. `grave`: also what is the user's own to decide otherwise. */
export type Setting = { key: string; scope: Scope; people: Person[]; at: number; grave?: boolean; /** Since when. */ graveAt?: number; /** The session that suggested it. */ by?: string };
/** What a session suggested, with the names as Lark gave them. */
export type Wish = { key: string; scope: Scope; people: Person[]; by: string; at: number; /** Offered for a direct chat because of this setting for a group, on the same terms. */ from?: { key: string; set: number }; grave?: boolean; /** In an app beside Lark: the account it was suggested for. */ account?: string };
/** What the user can agree to together with a request from a direct chat: that this person, who decides in a group, decides in that chat too. */
export type Widen = { chat: string; person: Person; key: string; set: number; group: string; grave: boolean };
/** One message that asks: in the group for all of them, or in a direct chat for one. */
export type Post = { to: string[]; chat?: string; /** Lark drops a second send with the same key. */ key: string; message?: string; at: number; tries: number; tried: number; reminded?: number; reminder?: string;
  /** Waits until then, so that others can go out in the same message. */
  hold?: number;
  /** In an app beside Lark: when it went out, as far as is known. `message` is there once it was found in the chat. */
  out?: number;
  /** Its number in a message with several questions, how many those were, and that the person was asked once which one they mean. */
  n?: number; of?: number; back?: true };
/** Whom a request was put to instead of to the user, and under which setting. */
export type Asked = {
  key: string; scope: Scope; people: Person[]; set: number; grave?: boolean; project?: string;
  /** The app beside Lark it is asked in (../side-deputy.ts): which desk, and for which account. */
  ref?: string; account?: string;
  /** The group it is asked in. Absent: in direct chats. */
  chat?: string; title?: string;
  /** The message of the group it answers, and whether that is in a topic. */
  under?: string; topic?: boolean;
  posts: Post[];
  /** Nobody asked: they said it by themselves (go-ahead.ts). The first post is their message. `met`: their condition, and how the session saw to it. */
  said?: { message: string; text: string; at: number; undo: string; met?: string };
  /** Answers and reactions that were dealt with. */
  seen?: string[];
  /** Nothing is looked for any more. */
  closed?: boolean;
};
/** Who answered. A delegate under which setting: its scope and since when. */
export type By = { who: "user" | "delegate"; id: string; name?: string; scope?: Scope; set?: number };

const KEY = "delegates", WISH_MS = 3 * 86_400_000;
export const MOST = 5;
type Saved = { owner: string; list: Record<string, Setting> };
const saved = (desk: Desk): Saved => {
  const s = desk.get<Saved | null>(KEY), owner = desk.plan()?.owner ?? "";
  return s && s.owner === owner ? s : { owner, list: {} };
};
export const rank = { group: 0, project: 1, all: 2 };
export const keyOf = (s: Scope): string => (s.kind === "group" ? "group:" + s.chat : s.kind === "project" ? "project:" + projectKey(s.project) : "all");
const ranked = (list: Record<string, Setting>): Setting[] => Object.values(list).sort((a, b) => rank[a.scope.kind] - rank[b.scope.kind] || a.at - b.at);
/** What the user set for good. What holds now can differ while they are on leave (own-leave.ts). */
export const settings = (desk: Desk): Setting[] => ranked(saved(desk).list);
const inForce = (desk: Desk): Record<string, Setting> => withLeave(saved(desk).list, leaveNow(desk), keyOf);
export const settingOf = (desk: Desk, key: string): Setting | undefined => { const { list } = saved(desk); return Object.hasOwn(list, key) ? list[key] : undefined; };
/** The closest one counts: the group's, then the project's, then the one for everything. */
export const settingFor = (desk: Desk, at: { chat?: string; project?: string }): Setting | undefined => settingIn(ranked(inForce(desk)), at);
/** What will hold during this leave, the closest ones first. */
export const during = (desk: Desk, l: OwnLeave): Setting[] => ranked(withLeave(saved(desk).list, l, keyOf));
export function settingIn(all: readonly Setting[], at: { chat?: string; project?: string }): Setting | undefined {
  const k = projectKey(at.project);
  return all.find((s) => s.scope.kind === "group" && s.scope.chat === at.chat)
    ?? (k === "" ? undefined : all.find((s) => s.scope.kind === "project" && [s.scope.project, ...s.scope.names].some((n) => projectKey(n) === k)))
    ?? all.find((s) => s.scope.kind === "all");
}
/** The desk whose setting it goes by. None: that app or account is gone. */
export const deskOf = (main: Desk, to: Asked): Desk | undefined => (to.ref === undefined ? main : main.others.find((d) => d.ref === to.ref && (d.plan() as ReturnType<Desk["plan"]> | undefined)?.owner === to.account));
/** Those who were asked and may still decide. Empty once the user ended or narrowed the setting. */
export function still(desk: Desk, to: Asked): Person[] {
  const d = deskOf(desk, to), s = d && inForce(d)[to.key];
  return s === undefined || (to.grave && !s.grave) ? [] : to.people.filter((p) => s.people.some((x) => x.id === p.id));
}

const change = (desk: Desk, key: string, event: string, to: (s: Setting | undefined) => Setting | undefined): void => {
  desk.db.transaction(() => {
    const s = saved(desk), { [key]: was, ...rest } = s.list, next = to(was);
    desk.set(KEY, { ...s, list: next ? { ...rest, [key]: next } : rest } satisfies Saved);
    desk.event("", event);
  }).immediate();
};
/** Only perform() calls these, after the user's press. `wished` is the suggestion they were shown: another one since then is not agreed to. High-risk matters start switched off. */
export function setDelegates(desk: Desk, key: string, wished: number, at = Date.now()): void {
  const w = wishes(desk, at).find((x) => x.key === key);
  if (!w || w.at !== wished || (w.account !== undefined && w.account !== desk.plan()?.owner)) throw Error("Changed");
  if (w.from && !holds(desk, w.from, w.people[0]!.id, w.grave === true)) throw Error("Changed");
  change(desk, key, "delegate", () => ({ key, scope: w.scope, people: w.people, at, by: w.by, ...(w.grave ? { grave: true } : {}) }));
  dropWish(desk, key);
}
/** The setting for the group is still the one the user was shown. */
const holds = (desk: Desk, from: { key: string; set: number }, person: string, grave: boolean): boolean => {
  const s = settingOf(desk, from.key);
  return s !== undefined && s.at === from.set && (s.grave === true) === grave && s.people.some((p) => p.id === person);
};
const directScope = (w: Widen): Scope => ({ kind: "group", chat: w.chat, title: w.person.name, direct: true });
export const canWiden = (desk: Desk, w: Widen): boolean => holds(desk, w, w.person.id, w.grave) && settingOf(desk, "group:" + w.chat) === undefined && !leftIn(desk.db).has(w.person.id);
/** Only decide() calls this, for the user's own answer. */
export function widenTo(desk: Desk, w: Widen, at = Date.now()): boolean {
  if (!canWiden(desk, w)) return false;
  const scope = directScope(w), key = keyOf(scope);
  change(desk, key, "delegate", () => ({ key, scope, people: [w.person], at, ...(w.grave ? { grave: true } : {}) }));
  dropWish(desk, key);
  return true;
}
/** Is `chat` the direct chat with somebody who decides in a group? The user is offered once that they decide there too; again only after that setting changed. */
export async function toWiden(desk: Desk, chat: string): Promise<Widen | undefined> {
  if (leaveNow(desk) !== undefined || settingOf(desk, "group:" + chat) !== undefined) return undefined;
  const gone = leftIn(desk.db), groups = settings(desk).filter((s) => s.scope.kind === "group" && !s.scope.direct).reverse();
  const ids = [...new Set(groups.flatMap((s) => s.people.map((p) => p.id)))].filter((id) => !gone.has(id));
  if (ids.length === 0) return undefined;
  const person = (await lookUp(desk, ids).catch(() => [])).find((p) => p.chat === chat), s = groups.find((g) => g.people.some((p) => p.id === person?.id));
  if (person === undefined || s?.scope.kind !== "group") return undefined;
  const seen = desk.get<{ key: string; set: number; grave: boolean } | null>("widen:" + chat), grave = s.grave === true;
  if (seen && seen.key === s.key && seen.set === s.at && seen.grave === grave) return undefined;
  return { chat, person: { id: person.id, name: person.name }, key: s.key, set: s.at, group: s.scope.title, grave };
}
/** The request with the offer is out: not again, and for three days the user finds it beside the settings as well. */
export function offered(desk: Desk, w: Widen, by: string, at = Date.now()): void {
  const scope = directScope(w), key = keyOf(scope);
  desk.set("widen:" + w.chat, { key: w.key, set: w.set, grave: w.grave });
  desk.set("delegate-wish:" + key, { key, scope, people: [w.person], by, at, from: { key: w.key, set: w.set }, ...(w.grave ? { grave: true } : {}) } satisfies Wish);
}

/** For the wake about a message: whether the writer decides for the user there, and in a direct chat also that they do not. Nothing when they decide nowhere. */
export function decidesHere(env: NodeJS.ProcessEnv, who: string, chat: string, told: readonly string[], lang: Locale, direct = true): { lines: string[]; tells: string[] } {
  return outside(env, (_list, _traits, db) => {
    const read = <T>(k: string) => { const r = db.query("select v from local where k=?").get(k) as { v: string } | null; return r && (JSON.parse(r.v) as T | null); };
    const s = read<Saved>(KEY), none = { lines: [], tells: [] };
    if (!s || s.owner !== read<{ owner: string }>("plan")?.owner || leftIn(db).has(who)) return none;
    const l = read<OwnLeave>("leave:me"), today = dayKey(Date.now()), all = Object.values(withLeave(s.list, l && l.by === s.owner && l.from <= today && today <= l.to ? l : undefined, keyOf)), here = all.find((x) => x.key === "group:" + chat), has = (x: Setting | undefined) => x?.people.some((p) => p.id === who) === true;
    const groups = all.filter((x) => x.scope.kind === "group" && !x.scope.direct && has(x)).sort((a, b) => b.at - a.at);
    // The closest setting counts, so one for everything or for a project says nothing where the group has its own.
    const every = all.find((x) => x.scope.kind === "all"), some = here !== undefined ? [] : all.filter((x) => x.scope.kind === "project" && has(x)), wide = here !== undefined ? (!direct && has(here) ? here : undefined) : has(every) ? every : some[0];
    if (wide === undefined && (!direct || (here !== undefined ? !has(here) : groups.length === 0))) return none;
    const of = wide ?? here ?? groups[0]!, w = delegateWords[lang], line = wide !== undefined ? hereWords[lang](of.people.find((p) => p.id === who)!.name, wide.scope.kind === "project" ? some.slice(0, 3).map((x) => (x.scope as { project: string }).project) : [], wide.grave === true) : here !== undefined ? w.hereToo(of.people.find((p) => p.id === who)!.name, of.grave === true, chat)
      : w.notHere(of.people.find((p) => p.id === who)!.name, groups.slice(0, 3).map((x) => (x.scope as { title: string }).title.slice(0, 40)), of.grave === true, chat);
    // As with what is told about people, only the last one said about this chat holds.
    const key = "who:decides-" + chat + ":" + Bun.hash(line).toString(36);
    return told.includes(key) ? none : { lines: [line], tells: [key] };
  }) ?? { lines: [], tells: [] };
}
/** The same in a direct chat of an app beside Lark, where only that chat counts and high-risk matters stay with the user (side-deputy.ts). */
export function decidesBeside(env: NodeJS.ProcessEnv, app: string, at: string, told: readonly string[], lang: Locale): { lines: string[]; tells: string[] } {
  const none = { lines: [], tells: [] }, root = join(env.SHIKIGAMI_HOME || join(env.HOME || homedir(), ".shikigami"), "oncall"), { account, chat } = app === "wechat" ? splitChat(at) : { account: "", chat: at }, path = join(root, account ? app + "~" + account : app, "desk.sqlite");
  if (!existsSync(path)) return none;
  try {
    const db = new Database(path, { readonly: true });
    try {
      db.exec("pragma busy_timeout=2000");
      const read = <T>(k: string) => { const r = db.query("select v from local where k=?").get(k) as { v: string } | null; return r && (JSON.parse(r.v) as T | null); }, s = read<Saved>(KEY);
      if (!s || s.owner !== read<{ owner: string }>("plan")?.owner || read("paused")) return none;
      const mine = Object.values(s.list).filter((x) => x.scope.kind !== "group" && x.people.some((p) => p.chat === chat)), every = mine.find((x) => x.scope.kind === "all"), of = every ?? mine[0];
      if (of === undefined) return none;
      const line = hereWords[lang](of.people.find((p) => p.chat === chat)!.name, every ? [] : mine.slice(0, 3).map((x) => (x.scope as { project: string }).project), false), key = "who:decides-" + at + ":" + Bun.hash(line).toString(36);
      return told.includes(key) ? none : { lines: [line], tells: [key] };
    } finally { db.close(); }
  } catch { return none; }
}
/** `id`: only this person. */
export function endDelegates(desk: Desk, key: string, id?: string): void {
  change(desk, key, "undelegate", (s) => {
    if (!s) throw Error("Changed");
    const people = id === undefined ? [] : s.people.filter((p) => p.id !== id);
    return people.length > 0 ? { ...s, people } : undefined;
  });
}
export function setGrave(desk: Desk, key: string, set: number, on: boolean, at = Date.now()): void {
  change(desk, key, on ? "grave" : "ungrave", (s) => { if (!s || s.at !== set) throw Error("Changed"); return { ...s, grave: on, ...(on ? { graveAt: at } : {}) }; });
}

export const wishes = (desk: Desk, at = Date.now()): Wish[] =>
  (desk.db.query("select v from local where k glob 'delegate-wish:*' and v!='null' order by rowid").all() as { v: string }[]).map((r) => JSON.parse(r.v) as Wish)
    .filter((w) => at - w.at < WISH_MS).sort((a, b) => a.at - b.at);
export const dropWish = (desk: Desk, key: string): void => { desk.db.run("delete from local where k=?", ["delegate-wish:" + key]); };

/** The people of a group. Bots are not among them. */
export async function members(desk: Desk, chat: string): Promise<Person[]> {
  const out: Person[] = [];
  let token = "";
  for (let page = 0; page < 10; page++) {
    const r = await desk.api.get("im", "chat.members", "get", "--params", JSON.stringify({ chat_id: chat, member_id_type: "open_id", page_size: 100, ...(token ? { page_token: token } : {}) }));
    for (const m of (r.items ?? []) as { member_id?: string; name?: string }[]) if (typeof m.member_id === "string" && typeof m.name === "string") out.push({ id: m.member_id, name: m.name });
    token = typeof r.page_token === "string" ? r.page_token : "";
    if (r.has_more !== true || token === "") break;
  }
  return out;
}
/** People by their open_id, with the direct chat there is with each. */
export async function lookUp(desk: Desk, ids: string[]): Promise<(Person & { chat?: string })[]> {
  const r = await desk.api.get("contact", "+search-user", "--user-ids", ids.join(","));
  return ((r.users ?? []) as { open_id?: string; localized_name?: string; p2p_chat_id?: string }[]).flatMap((u) => (u.open_id && u.localized_name ? [{ id: u.open_id, name: u.localized_name, ...(/^oc_\w+$/.test(u.p2p_chat_id ?? "") ? { chat: u.p2p_chat_id } : {}) }] : []));
}

/** What a session must not read into a setting for a group. */
export const ONLY = "only for this group, not in direct chats with them or in other groups";
const usage = "delegate [suggest (--chat <oc_…> | --project <name> | --all) <ou_person> [<ou_person> …]], at most " + MOST + " people, the one to ask first in front";
/** A session suggests somebody. The names the user will read come from Lark, not from the session. */
export async function suggest(desk: Desk, by: string, where: { chat?: string; project?: string; all?: boolean }, ids: string[], at = Date.now()): Promise<Wish> {
  if (ids.length === 0) throw Error(usage);
  const { scope, people } = await resolve(desk, where, ids);
  const old = settingOf(desk, keyOf(scope));
  if (old && old.people.map((p) => p.id).join() === ids.join()) throw Error("The user has set this already");
  const w: Wish = { key: keyOf(scope), scope, people, by, at };
  desk.set("delegate-wish:" + w.key, w);
  return w;
}
/** Where, and who, with the names as Lark gives them. */
export async function resolve(desk: Desk, where: { chat?: string; project?: string; all?: boolean }, ids: string[]): Promise<{ scope: Scope; people: Person[] }> {
  const owner = desk.plan()?.owner;
  if (!owner) throw Error("On-call is not set up");
  if ([where.chat, where.project, where.all].filter(Boolean).length !== 1 || ids.length > MOST || new Set(ids).size !== ids.length || ids.some((x) => !/^ou_\w+$/.test(x)) || (where.chat && !/^oc_\w+$/.test(where.chat))) throw Error(usage);
  if (desk.api.identity() !== owner) throw Error("Lark login changed");
  if (ids.includes(owner)) throw Error("That is the user");
  let scope: Scope = { kind: "all" };
  if (where.chat) {
    const info = await desk.api.get("im", "chats", "get", "--params", JSON.stringify({ chat_id: where.chat }));
    if (info.chat_mode === "p2p") throw Error("Not a group");
    scope = { kind: "group", chat: where.chat, title: (typeof info.name === "string" && info.name.trim()) || where.chat };
  } else if (where.project) {
    if (projectKey(where.project) === "" || where.project.length > 60) throw Error(usage);
    const project = projectOf(desk, where.project);
    scope = { kind: "project", project, names: projects(desk).also[project] ?? [] };
  }
  if (ids.length === 0) return { scope, people: [] };
  const found = where.chat ? await members(desk, where.chat) : await lookUp(desk, ids);
  const gone = leftIn(desk.db);
  const people = ids.map((id) => { if (gone.has(id)) throw Error("Has left the company, name somebody else: " + id); const p = found.find((x) => x.id === id); if (!p) throw Error(where.chat ? "Not a person in this group: " + id : "No such person in Lark: " + id); return { id, name: p.name }; });
  return { scope, people };
}
/** `oncall delegate`: what is set, for sessions. There is no command that sets it. */
export async function delegate(desk: Desk, args: string[], session: () => string): Promise<void> {
  const show = (s: Setting | Wish) => ({ scope: s.scope.kind, ...(s.scope.kind === "group" ? s.scope.direct ? { chat: s.scope.chat, directChatWith: s.scope.title } : { chat: s.scope.chat, group: s.scope.title, counts: ONLY } : s.scope.kind === "project" ? { project: s.scope.project, ...(s.scope.names.length > 0 ? { alsoCalled: s.scope.names } : {}) } : {}), people: s.people });
  if (args.length === 0) return console.log(JSON.stringify({ set: settings(desk).map((s) => ({ ...show(s), highRisk: s.grave === true, since: new Date(s.at).toISOString() })), suggested: wishes(desk).map((w) => ({ ...show(w), by: w.by })) }));
  if (args[0] !== "suggest") throw Error(usage);
  const left = args.slice(1), value = (flag: string) => { const i = left.indexOf(flag); return i < 0 ? undefined : (left.splice(i, 2)[1] ?? ""); };
  const chat = value("--chat"), project = value("--project"), all = left.includes("--all");
  const w = await suggest(desk, session(), { chat, project, all }, left.filter((x) => x !== "--all"));
  console.log("Suggested: " + w.people.map((p) => p.name).join(", ") + ". Nothing is set yet. Only the user can do that: in the Mac app under Settings > Trust, or on the on-call tab. Tell them it is there.");
}

/** More than graveHits(): here a question is a request to do it, so any such word sends it to the user. */
const MORE = /生产|正式(?:环境|服|库|站)|线上|上线|发版|部署|回滚|花钱|花费|费用|买|采购|续费|订阅|付费|扣费|充值|开通|授权|放开|权限|密钥|秘钥|密码|令牌|删|清空|作废|吊销|本番|支払|購入|課金|権限|削除|\b(?:prod|production|live|buy|purchase|subscri\w+|spend\w*|pay\w*|cost\w*|delet\w+|remov\w+|drop|deploy\w*|releas\w+|revok\w+|grant\w*|access|permissions?|passwords?|secrets?|tokens?|keys?)\b|(?<!\p{L})(?:producci[oó]n|compr\p{L}+|gast\p{L}+|pag(?:ar|o|amos)|borr\p{L}+|elimin\p{L}+|acceso|permiso|clave)(?!\p{L})/iu;
export const isGrave = (text: string): boolean => MORE.test(text.normalize("NFC")) || graveHits(text).length > 0;

type Words = {
  title: string; none: string; scope: (s: Scope) => string; set: (s: Scope, people: Person[]) => string; graveOn: string; grave: string; plain: string; end: string; drop: (name: string) => string;
  wish: (s: Scope, people: Person[], by: string) => string; agree: string; dismiss: string;
  confirm: (s: Scope, people: Person[], grave?: boolean) => string; confirmGrave: (s: Scope, people: Person[]) => string;
  waits: (names: string, group?: string) => string; moved: (names: string) => string; objected: (yes: string, no: string, said?: string) => string; late: (no: string, text: string, said?: string) => string; nudge: string;
  /** After a group's name in a list. */
  only: string;
  /** In a wake: they decide in these groups and not here; or here too. */
  notHere: (name: string, groups: string[], grave: boolean, chat: string) => string; hereToo: (name: string, grave: boolean, chat: string) => string;
  /** On a request: what one more reaction, or this button, agrees to. */
  widen: (w: Widen) => string; widenButton: (w: Widen) => string; widened: (w: Widen) => string; notWidened: (w: Widen) => string;
};
const names = (people: Person[], sep: string) => people.map((p) => p.name).join(sep);
const zhScope = (s: Scope) => (s.kind === "group" ? (s.direct ? "和 " + s.title + " 的私聊" : "群「" + s.title + "」") : s.kind === "project" ? "项目「" + [s.project, ...s.names].join(" / ") + "」" : "全局");
const enScope = (s: Scope) => (s.kind === "group" ? (s.direct ? "direct chat with " : "group ") + s.title : s.kind === "project" ? "project " + [s.project, ...s.names].join(" / ") : "everywhere");
const jaScope = (s: Scope) => (s.kind === "group" ? (s.direct ? s.title + " さんとの個人チャット" : "グループ「" + s.title + "」") : s.kind === "project" ? "プロジェクト「" + [s.project, ...s.names].join(" / ") + "」" : "すべて");
const esScope = (s: Scope) => (s.kind === "group" ? (s.direct ? "chat directo con " : "grupo ") + s.title : s.kind === "project" ? "proyecto " + [s.project, ...s.names].join(" / ") : "en todas partes");
const saidCall = " oncall ask --said ";
/** To a session that reads what they wrote: a yes that nobody asked for. */
export const saidHint: Record<Locale, string> = {
  zh: "对方主动说可以做某件事，也算同意，先核对再做：shikigami" + saidCall + "<这条消息的 id> --undo '<怎么撤回>' --back '<不算数时追问对方的一句话>' '<要做什么>'。",
  en: "A yes that they give by themselves counts too, once it is checked: shikigami" + saidCall + "<id of this message> --undo '<how to take it back>' --back '<what to ask them if it does not count>' '<what you do>'.",
  ja: "相手が自分から承認した場合も有効です。先に確認してください：shikigami" + saidCall + "<このメッセージの id> --undo '<戻し方>' --back '<有効でないときに聞く一文>' '<行うこと>'。",
  es: "Un sí que dé por su cuenta también vale, una vez comprobado: shikigami" + saidCall + "<id de este mensaje> --undo '<cómo deshacerlo>' --back '<qué preguntarle si no vale>' '<lo que haces>'.",
};
const hereWords: Record<Locale, (name: string, where: string[], grave: boolean) => string> = {
  zh: (n, p, g) => n + (p.length > 0 ? " 能替用户定项目" + p.map((x) => "「" + x + "」").join("、") + "的事" : " 在这里能替用户定") + (g ? "，包括高风险的事" : "，高风险的除外") + "。" + saidHint.zh,
  en: (n, p, g) => n + (p.length > 0 ? " decides for the user about the project " + p.join(", ") : " decides for the user here") + (g ? ", high-risk matters included. " : ", except high-risk matters. ") + saidHint.en,
  ja: (n, p, g) => n + " さんは" + (p.length > 0 ? "プロジェクト" + p.map((x) => "「" + x + "」").join("、") + "について" : "ここで") + "ユーザーの代わりに決められます" + (g ? "（高リスクのことも含む）。" : "（高リスクのことは除く）。") + saidHint.ja,
  es: (n, p, g) => n + " decide por el usuario " + (p.length > 0 ? "sobre el proyecto " + p.join(", ") : "aquí") + (g ? ", incluido lo de alto riesgo. " : ", salvo lo de alto riesgo. ") + saidHint.es,
};
export const delegateWords: Record<Locale, Words> = {
  zh: {
    title: "替你决定的人", none: "还没有。跟会话说「这个群的事问某某」「某项目的事问某某」，它提出来，你在这里确认",
    scope: zhScope, set: (s, p) => zhScope(s) + "：" + names(p, "、"), graveOn: "高风险的也由对方定", grave: "高风险的也交给对方", plain: "高风险的改回问我", end: "撤掉", drop: (n) => "去掉 " + n,
    wish: (s, p, by) => "建议：" + zhScope(s) + "的事由 " + names(p, "、") + " 决定（" + by + " 提的）", agree: "同意", dismiss: "不用",
    confirm: (s, p, g) => s.kind === "group" && s.direct ? "以后" + zhScope(s) + "里的请示也问 " + names(p, "、") + "，不再问你？只管这个私聊。会用你的账号在私聊里问，对方的回复或表情就算答复，主动说可以也算。你自己答的优先。" + (g ? "跟群里的设置一样，撤不回的事、发生产、删数据、花钱、给权限或密钥也由对方定。" : "撤不回的事、发生产、删数据、花钱、给权限或密钥，仍然问你。") + "随时可以撤掉。"
      : (s.kind === "all" ? "以后所有会话的请示都先问 " + names(p, "、") + "，不再问你？这会影响所有群和私聊，只有单独设了人的群和项目除外。" : "以后" + zhScope(s) + "的请示都问 " + names(p, "、") + "，不再问你？" + (s.kind === "group" ? "只管这个群，你们的私聊、别的群都不算。" : ""))
      + "会用你的账号去问：人在那个群里就在群里 @，群里的人都看得到；不在群里就私聊。" + (p.length > 1 ? "任何一个人答了就算，先答的为准；有人反对就先停，转来问你。私聊时从第一个人问起。" : "") + "对方的回复或表情就算答复，主动说可以做某件事也算，但不能再转给别人。你自己答的优先。撤不回的事、发生产、删数据、花钱、给权限或密钥，仍然问你。随时可以撤掉。",
    confirmGrave: (s, p) => (s.kind === "all" ? "所有群和私聊里，" : zhScope(s) + "的") + "撤不回的事、发生产、删数据、花钱、给权限或密钥，也由 " + names(p, "、") + " 决定，不再问你？对方主动说「可以发版」也算同意，夜里也算。撤不回的事会先问对方一句，答了才做。随时可以改回来。",
    waits: (n, g) => "⏳ 在等 " + n + " 答复（" + (g ? "群「" + g + "」" : "私聊") + "）。你也可以直接定，以你的为准。", moved: (n) => "↪️ 本来要问 " + n + "，没有问成，或者你改了设置，所以来问你。",
    objected: (yes, no, said) => "↪️ " + yes + " 同意过，后来 " + no + " 反对" + (said ? "：「" + said + "」" : "") + "。会话还没动手，已经停下，等你定。", late: (no, text, said) => "⚠️ " + no + " 反对一件已经动手的事" + (said ? "：「" + said + "」" : "") + "。会话已经收到，会先停下。事情是：" + text, nudge: "这个你看行吗？回这条就行",
    only: "（不含私聊和别的群）",
    notHere: (n, g, grave, chat) => n + " 在" + g.map((x) => "群「" + x + "」").join("、") + "能替用户定" + (grave ? "，包括高风险的事" : "，高风险的除外") + "，这个私聊里不算：这个人在这里说行，不等于用户同意。要用户定的事，用 shikigami oncall ask --chat " + chat + " '…'。",
    hereToo: (n, grave, chat) => "用户设了：这个私聊里的事 " + n + " 也能替用户定" + (grave ? "，包括高风险的事" : "，高风险的除外") + "。要定的事用 shikigami oncall ask --chat " + chat + " '…' 去问。" + saidHint.zh,
    widen: (w) => "🤝 同意，而且以后和 " + w.person.name + " 的私聊里也由对方定。对方在群「" + w.group + "」已经能替你定；" + (w.grave ? "跟那边一样，高风险的也由对方定" : "跟那边一样，高风险的仍然问你") + "。只管这个私聊，随时可以撤掉。",
    widenButton: (w) => "同意，和 " + w.person.name + " 的私聊里以后也由对方定", widened: (w) => "好，和 " + w.person.name + " 的私聊里以后也由对方替你定" + (w.grave ? "，包括高风险的事" : "，高风险的仍然问你") + "。可以在值班标签或 Mac App 里撤掉。", notWidened: (w) => "那件事已经按同意处理。和 " + w.person.name + " 的私聊没有设上，因为群里的设置在这期间改过。",
  },
  en: {
    title: "People who decide for you", none: "Nobody yet. Tell a session “ask Tess about things in this group” or “about this project”: it suggests that, and you confirm it here",
    scope: enScope, set: (s, p) => enScope(s) + ": " + names(p, ", "), graveOn: "also what is high-risk", grave: "Also what is high-risk", plain: "Ask me what is high-risk", end: "End", drop: (n) => "Remove " + n,
    wish: (s, p, by) => "Suggested, " + enScope(s) + ": " + names(p, ", ") + " (by " + by + ")", agree: "Agree", dismiss: "No",
    confirm: (s, p, g) => s.kind === "group" && s.direct ? "Ask " + names(p, ", ") + " instead of you about requests from the " + enScope(s) + " too? It covers this chat only. They are asked there from your account, and their reply or reaction is the answer, and so is a yes they give by themselves. What you answer comes first. " + (g ? "As in the group, they also decide what cannot be undone, production releases, deleting data, spending, and access or secrets. " : "What cannot be undone, production releases, deleting data, spending, and access or secrets still come to you. ") + "You can end it at any time."
      : (s.kind === "all" ? "Ask " + names(p, ", ") + " instead of you about the requests of every session? This affects all groups and direct chats, except groups and projects with people of their own. " : "Ask " + names(p, ", ") + " instead of you about requests for the " + enScope(s) + "? " + (s.kind === "group" ? "It covers this group only, not direct chats with them or other groups. " : ""))
      + "They are asked from your account: mentioned in the group if they are in it, where everybody can read it, else in a direct chat. " + (p.length > 1 ? "One answer is enough and the first counts. If another objects, it stops and comes to you. In direct chats the first person is asked first. " : "") + "Their reply or reaction is the answer, and so is a yes they give by themselves. They cannot pass it on. What you answer comes first. What cannot be undone, production releases, deleting data, spending, and access or secrets still come to you. You can end it at any time.",
    confirmGrave: (s, p) => "Let " + names(p, ", ") + " also decide what cannot be undone, production releases, deleting data, spending, and access or secrets, " + (s.kind === "all" ? "in all groups and direct chats" : "for the " + enScope(s)) + ", without asking you? When they say by themselves that a release may go out, that counts too, also at night. What cannot be undone is done only after they answered a question about it. You can change it back at any time.",
    waits: (n, g) => "⏳ Waiting for " + n + (g ? " in " + g : " in a direct chat") + ". You can decide as well, and your answer counts.", moved: (n) => "↪️ This was for " + n + ". They could not be asked, or you changed the setting.",
    objected: (yes, no, said) => "↪️ " + yes + " agreed, then " + no + " objected" + (said ? ": “" + said + "”" : "") + ". The session had not begun and has stopped. It is yours to decide.", late: (no, text, said) => "⚠️ " + no + " objects to something that has begun" + (said ? ": “" + said + "”" : "") + ". The session knows and will stop. It is about: " + text, nudge: "Is this OK with you? Just reply to this message",
    only: " (not direct chats or other groups)",
    notHere: (n, g, grave, chat) => n + " decides for the user in " + g.join(", ") + (grave ? ", high-risk matters included" : ", except high-risk matters") + ". That does not count in this direct chat: a yes from them here is not the user's. For what the user has to decide: shikigami oncall ask --chat " + chat + " '…'.",
    hereToo: (n, grave, chat) => "The user set that " + n + " decides for them in this direct chat too" + (grave ? ", high-risk matters included" : ", except high-risk matters") + ". Ask with shikigami oncall ask --chat " + chat + " '…'. " + saidHint.en,
    widen: (w) => "🤝 yes, and " + w.person.name + " also decides in your direct chat with them from now on. They already do in the group " + w.group + "; as there, " + (w.grave ? "high-risk matters are included" : "high-risk matters still come to you") + ". It covers this chat only, and you can end it at any time.",
    widenButton: (w) => "Yes, and " + w.person.name + " decides in our direct chat too", widened: (w) => "OK, " + w.person.name + " now decides for you in your direct chat too" + (w.grave ? ", high-risk matters included" : "; high-risk matters still come to you") + ". You can end it on the on-call tab or in the Mac app.", notWidened: (w) => "Your yes to that request counts. Nothing was set for the direct chat with " + w.person.name + ", because the setting for the group has changed since.",
  },
  ja: {
    title: "代わりに決める人", none: "まだいません。セッションに「このグループのことは○○さんに聞いて」「このプロジェクトは○○さんに」と伝えると提案が出るので、ここで確認してください",
    scope: jaScope, set: (s, p) => jaScope(s) + "：" + names(p, "、"), graveOn: "高リスクのことも含む", grave: "高リスクのことも任せる", plain: "高リスクのことは自分に聞く", end: "解除", drop: (n) => n + " を外す",
    wish: (s, p, by) => "提案: " + jaScope(s) + "のことは " + names(p, "、") + " が決める（" + by + "）", agree: "同意", dismiss: "不要",
    confirm: (s, p, g) => s.kind === "group" && s.direct ? "今後、" + jaScope(s) + "での確認も、あなたではなく " + names(p, "、") + " に聞きますか？このチャットだけが対象です。あなたのアカウントからそこで聞き、返信かリアクションが答えになります。あなたの返事が優先されます。" + (g ? "グループと同じく、元に戻せないこと、本番リリース、データ削除、支払い、権限や秘密情報もこの人が決めます。" : "元に戻せないこと、本番リリース、データ削除、支払い、権限や秘密情報は引き続きあなたに確認します。") + "いつでも解除できます。"
      : (s.kind === "all" ? "今後、すべてのセッションの確認を、あなたではなく " + names(p, "、") + " に聞きますか？すべてのグループと個人チャットに影響します。個別に設定したグループとプロジェクトは除きます。" : "今後、" + jaScope(s) + "の確認は、あなたではなく " + names(p, "、") + " に聞きますか？" + (s.kind === "group" ? "このグループだけが対象で、個人チャットやほかのグループは含みません。" : ""))
      + "あなたのアカウントから聞きます。そのグループにいればグループでメンションし、メンバー全員に見えます。いなければ個人チャットで聞きます。" + (p.length > 1 ? "誰か 1 人が答えれば有効で、最初の答えを採ります。ほかの人が反対したら止めて、あなたに確認します。個人チャットでは先頭の人から聞きます。" : "") + "返信かリアクションが答えになり、ほかの人に譲ることはできません。あなたの返事が優先されます。元に戻せないこと、本番リリース、データ削除、支払い、権限や秘密情報は引き続きあなたに確認します。いつでも解除できます。",
    confirmGrave: (s, p) => (s.kind === "all" ? "すべてのグループと個人チャットで" : jaScope(s) + "について") + "、元に戻せないこと、本番リリース、データ削除、支払い、権限や秘密情報も " + names(p, "、") + " が決め、あなたには確認しないようにしますか？相手が自分から「リリースしていいよ」と言った場合も承認になり、夜間も同じです。元に戻せないことは、質問に答えてもらってから行います。いつでも戻せます。",
    waits: (n, g) => "⏳ " + n + " の返事待ちです（" + (g ? "グループ「" + g + "」" : "個人チャット") + "）。あなたが決めることもでき、その答えが優先されます。", moved: (n) => "↪️ " + n + " に聞く予定でしたが、聞けなかったか、設定が変わったため、あなたに確認しています。",
    objected: (yes, no, said) => "↪️ " + yes + " が承認したあと、" + no + " が反対しました" + (said ? "：「" + said + "」" : "") + "。セッションは着手前に止めました。あなたが決めてください。", late: (no, text, said) => "⚠️ 着手済みのことに " + no + " が反対しています" + (said ? "：「" + said + "」" : "") + "。セッションには伝え、止めるようにしました。内容: " + text, nudge: "こちら、いかがでしょうか？このメッセージに返信ください",
    only: "（個人チャットやほかのグループは含みません）",
    notHere: (n, g, grave, chat) => n + " さんは" + g.map((x) => "グループ「" + x + "」").join("、") + "ではユーザーの代わりに決められます" + (grave ? "（高リスクのことも含む）" : "（高リスクのことは除く）") + "が、この個人チャットでは無効です。ここでの承諾はユーザーの承諾ではありません。確認は shikigami oncall ask --chat " + chat + " '…' で。",
    hereToo: (n, grave, chat) => "この個人チャットのことも " + n + " さんが決めるよう、ユーザーが設定しました" + (grave ? "（高リスクのことも含む）" : "（高リスクのことは除く）") + "。確認は shikigami oncall ask --chat " + chat + " '…' で行います。" + saidHint.ja,
    widen: (w) => "🤝 承認し、今後は " + w.person.name + " さんとの個人チャットのことも本人が決める。グループ「" + w.group + "」ではすでに任せています。" + (w.grave ? "同じく高リスクのことも含みます" : "同じく高リスクのことは引き続きあなたに確認します") + "。このチャットだけが対象で、いつでも解除できます。",
    widenButton: (w) => "承認し、" + w.person.name + " さんとの個人チャットも任せる", widened: (w) => "わかりました。" + w.person.name + " さんとの個人チャットのことも本人が決めます" + (w.grave ? "（高リスクのことも含む）" : "（高リスクのことは引き続きあなたに確認します）") + "。当番タブか Mac アプリで解除できます。", notWidened: (w) => "先ほどの件は承認として扱いました。グループの設定が変わっていたため、" + w.person.name + " さんとの個人チャットには設定していません。",
  },
  es: {
    title: "Quién decide por ti", none: "Nadie todavía. Dile a una sesión «en este grupo pregunta a Tess» o «para este proyecto»: lo propone y tú lo confirmas aquí",
    scope: esScope, set: (s, p) => esScope(s) + ": " + names(p, ", "), graveOn: "también lo de alto riesgo", grave: "También lo de alto riesgo", plain: "Lo de alto riesgo, a mí", end: "Quitar", drop: (n) => "Quitar a " + n,
    wish: (s, p, by) => "Propuesta, " + esScope(s) + ": " + names(p, ", ") + " (de " + by + ")", agree: "De acuerdo", dismiss: "No",
    confirm: (s, p, g) => s.kind === "group" && s.direct ? "¿Preguntar a " + names(p, ", ") + " en vez de a ti también lo que surja en el " + esScope(s) + "? Vale solo para este chat. Se pregunta allí desde tu cuenta, y su respuesta o reacción es la decisión. Lo que tú respondas va primero. " + (g ? "Como en el grupo, decide también lo que no se puede deshacer, producción, borrar datos, gastos y accesos o secretos. " : "Lo que no se puede deshacer, producción, borrar datos, gastos y accesos o secretos se te sigue preguntando a ti. ") + "Puedes quitarlo cuando quieras."
      : (s.kind === "all" ? "¿Preguntar a " + names(p, ", ") + " en vez de a ti lo que pida cualquier sesión? Afecta a todos los grupos y chats directos, salvo los grupos y proyectos con personas propias. " : "¿Preguntar a " + names(p, ", ") + " en vez de a ti lo que surja en el " + esScope(s) + "? " + (s.kind === "group" ? "Vale solo para este grupo, no para chats directos ni otros grupos. " : ""))
      + "Se pregunta desde tu cuenta: con una mención en el grupo si está en él, donde todos pueden leerlo, o si no en un chat directo. " + (p.length > 1 ? "Basta una respuesta y vale la primera. Si otra persona se opone, se para y te llega a ti. En chats directos se empieza por la primera persona. " : "") + "Su respuesta o reacción es la decisión, y no puede pasarla a otra persona. Lo que tú respondas va primero. Lo que no se puede deshacer, producción, borrar datos, gastos y accesos o secretos se te sigue preguntando a ti. Puedes quitarlo cuando quieras.",
    confirmGrave: (s, p) => "¿Que " + names(p, ", ") + " decidan también lo que no se puede deshacer, producción, borrar datos, gastos y accesos o secretos " + (s.kind === "all" ? "en todos los grupos y chats directos" : "en el " + esScope(s)) + ", sin preguntarte? Si dicen por su cuenta que se puede publicar, también cuenta, incluso de noche. Lo que no se puede deshacer se hace solo cuando respondan a una pregunta. Puedes cambiarlo cuando quieras.",
    waits: (n, g) => "⏳ Espera a " + n + (g ? " en " + g : " en un chat directo") + ". También puedes decidir tú, y vale lo tuyo.", moved: (n) => "↪️ Era para " + n + ". No se pudo preguntar o cambiaste el ajuste.",
    objected: (yes, no, said) => "↪️ " + yes + " aceptó y luego " + no + " se opuso" + (said ? ": «" + said + "»" : "") + ". La sesión no había empezado y se ha parado. Decides tú.", late: (no, text, said) => "⚠️ " + no + " se opone a algo ya empezado" + (said ? ": «" + said + "»" : "") + ". La sesión lo sabe y va a parar. Se trata de: " + text, nudge: "¿Te parece bien? Basta con responder a este mensaje",
    only: " (sin chats directos ni otros grupos)",
    notHere: (n, g, grave, chat) => n + " decide por el usuario en " + g.join(", ") + (grave ? ", también lo de alto riesgo" : ", salvo lo de alto riesgo") + ". En este chat directo no vale: su sí aquí no es el del usuario. Para lo que deba decidir el usuario: shikigami oncall ask --chat " + chat + " '…'.",
    hereToo: (n, grave, chat) => "El usuario ha fijado que " + n + " decide por él también en este chat directo" + (grave ? ", incluido lo de alto riesgo" : ", salvo lo de alto riesgo") + ". Pregunta con shikigami oncall ask --chat " + chat + " '…'. " + saidHint.es,
    widen: (w) => "🤝 sí, y " + w.person.name + " decide desde ahora también en vuestro chat directo. Ya lo hace en el grupo " + w.group + "; igual que allí, " + (w.grave ? "incluye lo de alto riesgo" : "lo de alto riesgo se te sigue preguntando a ti") + ". Vale solo para ese chat y puedes quitarlo cuando quieras.",
    widenButton: (w) => "Sí, y " + w.person.name + " decide también en nuestro chat", widened: (w) => "Vale, " + w.person.name + " decide por ti también en vuestro chat directo" + (w.grave ? ", incluido lo de alto riesgo" : "; lo de alto riesgo se te sigue preguntando a ti") + ". Puedes quitarlo en la pestaña de guardia o en la app del Mac.", notWidened: (w) => "Tu sí a esa petición vale. No se ha fijado nada para el chat directo con " + w.person.name + ", porque el ajuste del grupo ha cambiado.",
  },
};
