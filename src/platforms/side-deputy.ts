// People who decide for the user in the chat apps beside Lark (lark/oncall-delegate.ts has the settings, which are kept with
// the account of each app). These apps show no reactions and few of them say what a message answers, so a question always
// goes to one person in their direct chat, one at a time, and what they write next is the answer. Once anything else goes
// out there in the user's name, nothing is taken for an answer any more: the user decides. High-risk matters stay with them.
import { randomUUID } from "node:crypto";
import { APPS, localeOf, type Locale } from "../i18n.ts";
import { read, whole as inFull, MAX_WHOLE } from "../choices.ts";
import { isApproved, unmark } from "../mark.ts";
import { messageTime, readState } from "../wake.ts";
import { awayAt } from "./lark/away.ts";
import type { LarkMessage } from "./lark/chat.ts";
import { holds } from "./lark/holding.ts";
import { careOf, projectOf, projects, reviewed } from "./lark/know.ts";
import { projectKey } from "./lark/duty.ts";
import { NotSent } from "./lark/oncall-api.ts";
import { all, ask, asleep, MAX_ASK, object, save, stands, type About, type Ask } from "./lark/oncall-ask.ts";
import { delegateWords, deskOf, dropWish, endDelegates, isGrave, keyOf, MOST, rank, setDelegates, settingFor, settingOf, settings, still, wishes, type Person, type Post, type Scope, type Setting, type Wish } from "./lark/oncall-delegate.ts";
import { AT_ONCE, AWAKE_MS, cli, edit, last, MAX_TEXT, objects, REMIND_MS, settle, speaks, textHits, toUser, wroteLately, type Out, type Place, type Said, type Why } from "./lark/oncall-deputy.ts";
import { byAi } from "./lark/oncall-policy.ts";
import { keyOf as personKey } from "./lark/people.ts";
import { ownNames } from "./lark/routing.ts";
import { textHash } from "./lark/sent-log.ts";
import type { Desk } from "./lark/oncall.ts";

const MIN = 60_000, DAY = 24 * 60 * MIN, TRIES = 5;
/** A question that is not found in its chat for so long cannot be followed. */
const LOST_MS = 10 * MIN;

type Lines = { confirm: (app: string, where: string, names: string, several: boolean) => string; everything: string; group: (title: string) => string; project: (name: string) => string };
const words: Record<Locale, Lines> = {
  zh: { everything: "所有事", group: (x) => "群「" + x + "」的事", project: (x) => "项目「" + x + "」的事", confirm: (app, where, n, several) => "以后会话要请示" + where + "，不问你，改在 " + app + " 的私聊里问 " + n + "？会用你的账号发，对方接着回的话就是答复。" + (several ? "先问排在最前面的人，4 小时没回再问下一个。" : "") + "4 小时没人回，或者你在那个聊天里说了话，就改来问你。你答的优先。撤不回的事、发生产、删数据、花钱、给权限或密钥，仍然只问你。随时可以取消。试用功能，还没有用真实账号试过。" },
  en: { everything: "everything", group: (x) => "the group " + x, project: (x) => "the project " + x, confirm: (app, where, n, several) => "When a session has a question about " + where + ", ask " + n + " in a direct chat in " + app + " instead of you? It goes out from your account, and what they write next is the answer. " + (several ? "The first person is asked first, and the next one after 4 hours without a reply. " : "") + "If nobody replies within 4 hours, or you write in that chat yourself, the question comes to you. What you answer comes first. What cannot be undone, production releases, deleting data, spending, and access or secrets still come only to you. You can end it at any time. Beta: not tried with a real account yet." },
  ja: { everything: "すべてのこと", group: (x) => "グループ「" + x + "」のこと", project: (x) => "プロジェクト「" + x + "」のこと", confirm: (app, where, n, several) => "今後、" + where + "についてのセッションの確認は、あなたではなく " + n + " に " + app + " の個人チャットで聞きますか？あなたのアカウントから送り、相手が次に書いた内容が答えになります。" + (several ? "先頭の人から聞き、4 時間返事がなければ次の人に聞きます。" : "") + "4 時間返事がないとき、またはあなたがそのチャットに書き込んだときは、あなたに確認します。あなたの答えが優先されます。元に戻せないこと、本番リリース、データ削除、支払い、権限や秘密情報は、引き続きあなただけに確認します。いつでも解除できます。試験版で、実際のアカウントではまだ試していません。" },
  es: { everything: "todo", group: (x) => "el grupo " + x, project: (x) => "el proyecto " + x, confirm: (app, where, n, several) => "Cuando una sesión tenga una pregunta sobre " + where + ", ¿preguntar a " + n + " en un chat directo de " + app + " en vez de a ti? Sale desde tu cuenta, y lo que escriba después es la respuesta. " + (several ? "Se empieza por la primera persona y, tras 4 horas sin respuesta, se pregunta a la siguiente. " : "") + "Si nadie responde en 4 horas, o si escribes tú en ese chat, la pregunta te llega a ti. Lo que tú respondas va primero. Lo que no se puede deshacer, producción, borrar datos, gastos y accesos o secretos se te sigue preguntando solo a ti. Puedes quitarlo cuando quieras. Beta: aún no se ha probado con una cuenta real." },
};
const scopeText = (s: Scope, l: Locale): string => (s.kind === "all" ? words[l].everything : s.kind === "group" ? words[l].group(s.title) : words[l].project([s.project, ...s.names].join(" / ")));
/** The whole question the user agrees to. */
export const confirmText = (d: Desk, w: Pick<Wish, "scope" | "people">, l: Locale): string => words[l].confirm(d.called(l), scopeText(w.scope, l), w.people.map((p) => p.name).join(l === "zh" || l === "ja" ? "、" : ", "), w.people.length > 1);

const planOf = (d: Desk) => d.plan() as ReturnType<Desk["plan"]> | undefined;
const off = (d: Desk): boolean => d.trial() || !!d.get("paused");
/** Who decides this in an app beside Lark, or why it is the user. Undefined: nobody is set for it there, or Lark has a closer setting. */
export function sideGoes(main: Desk, place: Place, text: string, about: About): { desk: Desk; to: Setting } | { why: Why } | undefined {
  const own = main.plan() ? settingFor(main, place) : undefined;
  const found = main.others.filter((d) => planOf(d)).flatMap((desk) => { const to = settingFor(desk, place); return to ? [{ desk, to }] : []; })
    .sort((a, b) => rank[a.to.scope.kind] - rank[b.to.scope.kind] || a.to.at - b.to.at)[0];
  if (!found || (own && rank[own.scope.kind] <= rank[found.to.scope.kind])) return undefined;
  if (about.blocked) return { why: "blocked" };
  if (about.final !== undefined || isGrave(text) || (about.what !== undefined && isGrave(about.what))) return { why: "grave" };
  const { first } = careOf(main), shown = reviewed(found.desk);
  if (found.to.people.some((p) => first.has(personKey(found.desk.app, p.id)) || shown.includes(p.chat!))) return { why: "shown" };
  return off(found.desk) ? { why: "held" } : found;
}

/** Puts a request to them. The service sends it. Throws when the text is not fit to go out. */
export async function askSide(main: Desk, owner: string, text: string, place: Place, about: About, l: Locale, at = Date.now()): Promise<{ ask: Ask; why?: Why } | undefined> {
  const body = about.choice ? inFull(text, about.choice, speaks(text, localeOf(main.get("locale")))) : text.trim(), go = sideGoes(main, place, body, about), w = cli(l);
  if (!go) return undefined;
  const user = async (why?: Why) => ({ ask: await ask(main, owner, body, at, undefined, about), ...(why ? { why } : {}) });
  if (stands(main, owner, about, at)) return user();
  if ("why" in go) return user(go.why);
  if (body === "" || body.length > MAX_ASK) throw Error(w.head + "\n· " + w.long);
  const { desk: d, to: set } = go, gone = awayAt(main.db, at), people = set.people.filter((p) => !gone.has(personKey(d.app, p.id)));
  if (people.length === 0) return user("gone");
  const open = all(main).filter((a) => a.state === "open" && a.to?.ref === d.ref && a.to.key === set.key), same = open.find((a) => a.owner === owner && a.text === body);
  if (same) return { ask: same };
  if (open.length >= AT_ONCE) throw Error(w.many(people.map((p) => p.name).join(", ")));
  const hits = textHits(body, ownNames(readState(process.env)), [], l, [], process.env, about.choice ? MAX_WHOLE : MAX_TEXT);
  if (hits.length > 0) throw Error([w.head, ...hits.map((h) => "· " + h)].join("\n"));
  const a: Ask = { id: randomUUID().slice(0, 8), owner, text: body, at, state: "open", ...(about.short ? { short: about.short } : {}), ...(about.what ? { what: about.what } : {}), ...(about.readOnly ? { readOnly: true } : {}), ...(about.choice ? { choice: about.choice } : {}),
    to: { key: set.key, scope: set.scope, people, set: set.at, ref: d.ref, account: planOf(d)!.owner, ...(place.project ? { project: place.project } : {}), posts: [post(people[0]!, at)] } };
  save(main, a);
  return { ask: a };
}
const post = (p: Person, at: number): Post => ({ to: [p.id], chat: p.chat!, key: randomUUID(), at, tries: 0, tried: 0 });
const nextOne = (main: Desk, a: Out, at: number): Person | undefined => { const gone = awayAt(main.db, at), d = deskOf(main, a.to); return still(main, a.to).find((p) => !gone.has(personKey(d!.app, p.id)) && !a.to.posts.some((x) => x.to.includes(p.id))); };
/** The next of them, or the user. */
function onward(main: Desk, a: Out, at: number): void {
  const p = nextOne(main, a, at);
  if (p) edit(main, a.id, (to) => ({ posts: [...to.posts, post(p, at)] })); else toUser(main, a.id);
}

const looked = new WeakMap<Desk, Map<string, number>>();
/** One look: send what waits, read the answers, and go on to the next person or to the user. */
export async function sideRound(main: Desk, at = Date.now()): Promise<void> {
  const get = (id: string) => main.get<Ask | null>("ask:" + id), mine = all(main).filter((a): a is Out => a.to?.ref !== undefined && !a.to.closed);
  for (const a of mine) {
    if (a.state !== "open") {
      // Somebody may think better of it, until it has begun or for a day.
      if (a.by?.who !== "delegate" || a.begun !== undefined || at - (a.decided ?? 0) > DAY) edit(main, a.id, () => ({ closed: true }));
      else if (due(main, a, at)) await lookSide(main, a, at).catch(() => {});
      continue;
    }
    const d = deskOf(main, a.to), p = a.to.posts.at(-1)!;
    if (!d || still(main, a.to).length === 0) { toUser(main, a.id); continue; }
    if (p.out === undefined) { await send(main, d, a, p, at); continue; }
    if (due(main, a, at)) await lookSide(main, a, at).catch(() => {}); // the next look
    const now = get(a.id);
    if (now?.state !== "open" || !now.to || now.to.posts.at(-1)!.key !== p.key) continue;
    if (!now.to.posts.at(-1)!.message ? at - p.out > LOST_MS : at - p.out >= REMIND_MS && !asleep(at, main)) onward(main, now as Out, at);
  }
}
function due(main: Desk, a: Out, at: number): boolean {
  const map = looked.get(main) ?? new Map<string, number>(), old = at - (a.decided ?? a.to.posts.at(-1)!.out ?? at) > 60 * MIN, slow = deskOf(main, a.to)?.api.slow === true;
  looked.set(main, map);
  if (at - (map.get(a.id) ?? 0) < (slow ? 1 : 0.25) * (old ? 5 : 1) * MIN) return false;
  map.set(a.id, at);
  return true;
}
/** At night the first question goes out only while they are writing there. */
async function talking(main: Desk, d: Desk, a: Out, p: Post, at: number): Promise<boolean> {
  if (a.to.posts.length > 1 || !due(main, a, at)) return false;
  try {
    if (d.api.owner !== a.to.account) d.ready();
    if (d.api.identity() !== a.to.account) return false;
    const { messages } = await d.api.read({ chat: p.chat!, name: "", scope: "person", peer: p.to[0]!, since: at - AWAKE_MS });
    return wroteLately(messages.filter((m) => m.sender?.id !== a.to.account).map((m) => ({ ...m, sender: { ...m.sender, id: p.to[0]! } })), p.to, a.to.account!, at);
  } catch { return false; }
}
async function send(main: Desk, d: Desk, a: Out, p: Post, at: number): Promise<void> {
  if (at - a.at > DAY) return toUser(main, a.id);
  if (off(d) || d.isShut(p.chat!) || at - p.tried < MIN) return;
  if (asleep(at, main) && !(await talking(main, d, a, p, at))) return;
  // One question at a time: else nothing tells which one an answer is about.
  if (all(main).some((x) => x.id !== a.id && x.state === "open" && x.to?.ref === a.to.ref && x.to!.posts.at(-1)!.out !== undefined && x.to!.posts.at(-1)!.chat === p.chat)) return;
  if (p.tries >= TRIES) return onward(main, a, at);
  const text = a.text;
  try {
    if (d.api.owner !== a.to.account) d.ready();
    if (d.api.identity() !== a.to.account) return toUser(main, a.id);
  } catch { return last(main, a.id, { tries: p.tries + 1, tried: at }); } // signed out
  // Noted before it goes out: on-call must not take it for the user speaking, and nothing goes out twice after a restart.
  last(main, a.id, { tries: p.tries + 1, tried: at, out: at });
  d.set("said:" + p.chat, [textHash(text), ...(d.get<string[]>("said:" + p.chat) ?? [])].slice(0, 20));
  try { await d.api.say(p.chat!, text, p.to[0]!); }
  catch (e) { if (e instanceof NotSent) last(main, a.id, { out: undefined }); } // else it may have gone out: the chat tells
}

const flat = (x: string) => unmark(x).replace(/\s+/g, "");
/** Reads what they wrote after the question. */
export async function lookSide(main: Desk, a: Out, at: number): Promise<void> {
  const d = deskOf(main, a.to), p = a.state === "open" ? a.to.posts.at(-1)! : a.to.posts.find((x) => x.to.includes(a.by?.id ?? ""));
  if (!d || !p?.out || !p.chat) return;
  if (d.api.owner !== a.to.account) d.ready();
  if (d.api.owner !== a.to.account || d.api.identity() !== a.to.account) return;
  const { messages } = await d.api.read({ chat: p.chat, name: "", scope: "person", peer: p.to[0]!, since: p.out - 2 * MIN }), list = messages.toReversed(), me = a.to.account;
  const own = (m: LarkMessage) => m.sender?.id === me;
  const word = a.to.said, i = list.findIndex((m) => (word ? m.message_id === word.message : own(m)) && (p.message !== undefined ? m.message_id === p.message : flat(m.content ?? "") === flat(a.text)));
  if (word && (i < 0 || list[i]!.deleted === true || unmark(list[i]!.content ?? "").trim().slice(0, 300) !== word.text)) { if (a.by) await object(main, a.id, a.by, undefined, at); return; }
  if (i < 0) return;
  if (p.message === undefined) edit(main, a.id, (to) => ({ posts: to.posts.map((x) => (x.key === p.key ? { ...x, message: list[i]!.message_id! } : x)) }));
  const after = list.slice(i + 1), stop = after.findIndex(own), heard = word ? after.filter((m) => !own(m) && objects(unmark(m.content ?? ""))) : stop < 0 ? after : after.slice(0, stop);
  const seen = new Set(a.to.seen ?? []), found: Said[] = [];
  for (const m of heard) {
    if (!m.message_id || seen.has(m.message_id) || m.deleted || m.sender?.id === undefined || m.sender.sender_type === "app" || (m.msg_type !== "text" && m.msg_type !== "post") || !m.content?.trim()) continue;
    // What their AI wrote is not their answer, unless its mark says that they agreed to it.
    if (byAi(m, me!) && !isApproved(m.content)) continue;
    const said: Said = { by: p.to[0]!, at: messageTime(m) ?? at, kind: "words", text: unmark(m.content).trim(), ref: m.message_id }, r = a.choice && read(said.text!, a.choice, 1, 1);
    if (!a.choice) found.push(said);
    else if (r === "unclear" || r === undefined) { if (!holds(said.text!) && objects(said.text!)) found.push(said); }
    else if (r.kind === "pick") found.push({ ...said, text: r.text, pick: r.at });
    else if (r.kind === "words") found.push({ ...said, text: r.text });
    else { const { text: _, ...rest } = said; found.push({ ...rest, kind: r.kind }); }
  }
  const now = main.get<Ask | null>("ask:" + a.id);
  if (!now?.to || now.state !== a.state) return;
  const may = still(main, now.to).some((x) => x.id === p.to[0]);
  if (found.length > 0 && may && (await settle(main, now as Out, "", [], found, at))) edit(main, a.id, (to) => ({ seen: [...(to.seen ?? []), ...found.map((x) => x.ref)].slice(-80) }));
  // Something else went out there in the user's name: what comes next may be about that.
  if (stop >= 0 && main.get<Ask | null>("ask:" + a.id)?.state === "open") toUser(main, a.id);
}

const usage = "delegate [suggest (--chat <name of the group> | --project <name> | --all) <name> [<name> …]] | delegate end <key>. At most " + MOST + " people, by their exact names, the one to ask first in front";
/** `shikigami <app> oncall delegate`: what is set there, a suggestion, or the end of a setting. There is no command that sets it. */
export async function sideDelegate(d: Desk, main: Desk, args: string[], session: () => string, at = Date.now()): Promise<void> {
  const show = (x: Setting | Wish) => ({ key: x.key, scope: x.scope.kind, ...(x.scope.kind === "group" ? { chat: x.scope.chat, group: x.scope.title } : x.scope.kind === "project" ? { project: x.scope.project, ...(x.scope.names.length > 0 ? { alsoCalled: x.scope.names } : {}) } : {}), people: x.people.map((p) => p.name) });
  if (args.length === 0) return console.log(JSON.stringify({ app: d.app, set: settings(d).map((s) => ({ ...show(s), since: new Date(s.at).toISOString() })), suggested: wishes(d, at).map((w) => ({ ...show(w), by: w.by })) }));
  if (args[0] === "end") {
    if (args.length !== 2) throw Error(usage);
    if (!settingOf(d, args[1]!)) throw Error("Nothing is set under that key. See delegate");
    endDelegates(d, args[1]!);
    return console.log("Ended. Requests come to the user again.");
  }
  if (args[0] !== "suggest") throw Error(usage);
  const left = args.slice(1), value = (flag: string) => { const i = left.indexOf(flag); return i < 0 ? undefined : (left.splice(i, 2)[1] ?? ""); };
  const chat = value("--chat"), project = value("--project"), every = left.includes("--all"), names = left.filter((x) => x !== "--all");
  if ([chat, project, every || undefined].filter((x) => x !== undefined).length !== 1 || chat === "" || (project !== undefined && (projectKey(project) === "" || project.length > 60)) || names.length === 0 || names.length > MOST || new Set(names).size !== names.length || names.some((x) => x.startsWith("--"))) throw Error(usage);
  const by = session(), people: Person[] = [];
  d.ready();
  for (const name of names) {
    const t = await d.api.resolve("person", name), id = t.peer ?? t.chat;
    if (id === planOf(d)!.owner || planOf(d)!.owner.endsWith(":" + id)) throw Error("That is the user");
    people.push({ id, name: t.name, chat: t.chat });
  }
  const group = chat === undefined ? undefined : await d.api.resolve("group", chat), known = project === undefined ? undefined : projectOf(main, project);
  const scope: Scope = group ? { kind: "group", chat: group.chat, title: group.name } : known ? { kind: "project", project: known, names: projects(main).also[known] ?? [] } : { kind: "all" }, key = keyOf(scope), old = settingOf(d, key);
  if (old && old.people.map((p) => p.id).join() === people.map((p) => p.id).join()) throw Error("The user has set this already");
  d.set("delegate-wish:" + key, { key, scope, people, by, at, account: planOf(d)!.owner } satisfies Wish);
  console.log("Suggested: " + people.map((p) => p.name).join(", ") + ". Nothing is set yet. Only the user can do that: in the Shikigami app under Settings > AI and replies, or with shikigami oncall answer in their own terminal. Tell them it is there." + (d.trial() ? " While " + APPS[d.app].en + " is on trial nobody is asked: requests go on coming to the user." : ""));
}

/** For `oncall answer`: the suggestions of every app beside Lark, each with its whole question. */
export const suggestions = (main: Desk, l: Locale, at = Date.now()): { text: string; yes: () => void; no: () => void }[] => main.others.filter((d) => planOf(d)).flatMap((d) => wishes(d, at).filter((w) => w.account === planOf(d)!.owner).map((w) => ({
  text: delegateWords[l].wish(w.scope, w.people, w.by) + "\n\n" + confirmText(d, w, l), yes: () => setDelegates(d, w.key, w.at, at), no: () => dropWish(d, w.key) })));
