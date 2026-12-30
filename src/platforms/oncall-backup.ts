// Going back to a copy of what Shikigami keeps (src/backup.ts). The service goes on running meanwhile: only what the user chose or
// taught goes back, in one step for each app. What on-call is just doing stays as it is, and everything is paused.
import { Database } from "bun:sqlite";
import { randomUUID } from "node:crypto";
import { existsSync, renameSync, rmSync } from "node:fs";
import { version } from "../../package.json";
import { CHOICES, copies, copyFile, copyOf, dailyCopy, forgetCopies, makeCopy, nameOf, placeIn, RECORDS, sound, type Copy } from "../backup.ts";
import type { Locale } from "../i18n.ts";
import { dirname } from "node:path";
import { compareVersions, parseVersion } from "../upgrade.ts";
import type { Paused } from "./lark/oncall-controls.ts";
import type { Followup } from "./lark/followup.ts";
import { isFree, setFree } from "./lark/oncall-mandate.ts";
import type { Plan } from "./lark/oncall-policy.ts";
import type { Backups } from "./lark/oncall-app.ts";
import { Desk } from "./lark/oncall.ts";
import { followed } from "./lark/shift.ts";
import { dayKey } from "./lark/away.ts";
import { REVIEW, reviewed } from "./lark/know.ts";
import { leaveEnded, type OwnLeave } from "./lark/own-leave.ts";

/** What goes back with a copy: the user's choices, and what is known of people and projects with how far the learning got. A name with a colon stands for all that begin with it. */
export const GOES_BACK = ["locale", "trial", "zone", "notify", "trusted", "delegates", "selected", "project", "send-limit:", "note:", "memo:", "widen:", "heard-off", "heard-no", "tagrules",
  "person:", "met:", "apart:", "pron:", "trait:", "fact:", "away:", "heard:", "circles", "unlinked", "heirless", "nickasks", "projects", "left", "forgot", "friends",
  "know", "past", "learned:", "tidy", "book", "cards", "reread", "talk", "talk-", "groups-", "sweep", "groupstudy", "casual"] as const;
/** Those with rules of their own below. */
export const OWN_RULE = ["plan", "paused", "shut:", "follow:", "mandate:", "leave:me", REVIEW] as const;
const goes = (k: string): boolean => GOES_BACK.some((g) => (/[:-]$/.test(g) ? k.startsWith(g) : k === g));

export type NoWay = "gone" | "newer" | "copy";
export class NotBack extends Error { constructor(public why: NoWay) { super("backup: " + why); } }
export interface Back { /** The copy of how it was before, to undo it with. */ before?: string; /** Apps that were left alone: another account is signed in now. */ other: Desk[]; /** Files that were gone or broken and are there again. */ mended: string[] }

/** What the last one did, for the app. */
type Last = { at: number; to: number; other: string[]; mended: string[] };
type Row = { k: string; v: string };
function rowsOf(path: string): Row[] {
  const db = new Database(path, { readonly: true });
  try { return db.query("select k,v from local").all() as Row[]; } finally { db.close(); }
}

/** One app goes back, and is paused with it. False: the copy is of another account. */
function putBack(desk: Desk, rows: readonly Row[] | undefined, now: number, at: number): boolean {
  const was = new Map(rows?.map((r) => [r.k, r.v])), read = <T>(k: string): T | null => { const v = was.get(k); return v === undefined ? null : (JSON.parse(v) as T); };
  return desk.db.transaction(() => {
    const cur = desk.plan() as Plan | undefined, old = read<Plan>("plan"), same = rows !== undefined && !(cur && old && old.owner !== cur.owner);
    const base = same && old ? old : cur, held = desk.get<Paused | null>("paused"), then = same && old ? read<Paused>("paused") : held;
    if (base) {
      const groups = [...new Map([...(held?.groups ?? []), ...(then?.groups ?? []), ...followed(desk)].map((g) => [g.chat, g])).values()];
      for (const r of desk.rooms()) if (r.run) desk.set("cancel:" + r.run, true);
      desk.db.exec("delete from local where k glob 'room:*' or k glob 'alert:*' or k glob 'open:*'");
      desk.set("plan", {
        ...base, epoch: randomUUID(), allSince: 0, targets: {}, excluded: [...new Set([...base.excluded, ...(cur?.excluded ?? []), ...groups.map((g) => g.chat)])],
        exceptions: { ...base.exceptions, ...cur?.exceptions, ...Object.fromEntries(groups.map((g) => [g.chat, { ...g, scope: "group" as const, since: now }])) },
      } satisfies Plan);
      desk.set("paused", { all: base.allSince > 0 || then?.all === true, targets: { ...then?.targets, ...base.targets }, groups } satisfies Paused);
      desk.set("search", 0);
    }
    if (!same) return false;
    for (const { k } of desk.db.query("select k from local").all() as { k: string }[]) if (goes(k)) desk.db.run("delete from local where k=?", [k]);
    const put = desk.db.query("insert or replace into local values(?,?)");
    // Groups whose answers the user wants to see first: those of then and of now.
    const shown = [...new Set([...reviewed(desk), ...(read<string[]>(REVIEW) ?? [])])];
    if (shown.length > 0) put.run(REVIEW, JSON.stringify(shown));
    // The user's own leave: what they said last counts. One from the copy is for when nothing was said since, and it is not over.
    const off = read<OwnLeave>("leave:me");
    if (off && !desk.get("leave:me") && leaveEnded(desk) < at && off.to >= dayKey(now)) put.run("leave:me", was.get("leave:me")!);
    for (const [k, v] of was) {
      if (goes(k)) put.run(k, v);
      // A chat that the user switched off since stays off, as one that was off then is again.
      else if (k.startsWith("shut:") && desk.get(k) === undefined) put.run(k, v);
      else if (k.startsWith("follow:")) {
        // It may have been asked since: one that is still known stays as it is.
        const f = read<Followup>(k);
        if (!f || f.state === "done" || desk.get(k)) continue;
        // One that comes back is shown before it goes out: nobody knows what was asked in the meantime.
        const { run: _r, until: _u, tries: _t, seen: _s, text: _x, key: _k, askId: _i, about: _a, approved: _p, ...rest } = f;
        put.run(k, JSON.stringify({ ...rest, state: f.state === "waiting" ? "waiting" : "set", show: true } satisfies Followup));
      }
    }
    return true;
  }).immediate();
}

export function goBack(main: Desk, id: string, env: NodeJS.ProcessEnv = process.env, now = Date.now()): Back {
  const c = copies(env).find((x) => x.id === id), mine = parseVersion(version), its = c && parseVersion(c.version);
  if (!c || c.files.some((f) => !existsSync(copyOf(env, id, f)))) throw new NotBack("gone");
  if (mine && its && compareVersions(mine, its) < 0) throw new NotBack("newer");
  const all = [main, ...main.others], from = new Map<Desk, Row[]>();
  // Read before anything is changed: a copy that is broken by now changes nothing.
  try { for (const d of all) { const f = nameOf(env, d.db.filename); if (c.files.includes(f)) from.set(d, rowsOf(copyOf(env, id, f))); } } catch { throw new NotBack("gone"); }
  let before: Copy | undefined;
  try { before = makeCopy("back", env, now); } catch { throw new NotBack("copy"); }
  const open = new Set(all.map((d) => nameOf(env, d.db.filename)));
  if (before?.missed.some((f) => open.has(f))) throw new NotBack("copy");
  // First of all nobody is answered any more, wherever that is.
  const other = all.filter((d) => !putBack(d, from.get(d), now, c.at) && from.has(d));
  if (isFree(main, now)) setFree(main, false, now);
  const mended: string[] = [];
  // An app whose own database is broken could not be opened at all. It begins anew with what the copy has.
  for (const f of c.files.filter((x) => x.endsWith("/desk.sqlite") && !open.has(x) && existsSync(placeIn(env, x)) && !sound(placeIn(env, x)))) {
    const rows = rowsOf(copyOf(env, id, f)), path = placeIn(env, f);
    putAside(path);
    const d = new Desk(undefined, dirname(path));
    try { putBack(d, rows, now, c.at); mended.push(f); } finally { d.db.close(); }
  }
  for (const f of c.files.filter((x) => CHOICES.includes(x) || (RECORDS.includes(x) && !sound(placeIn(env, x))))) {
    const to = placeIn(env, f), base = f.endsWith(".sqlite"), part = to + "." + process.pid + ".back" + (base ? ".sqlite" : ".json");
    try {
      rmSync(part, { force: true });
      copyFile(copyOf(env, id, f), part);
      if (base) for (const x of ["-wal", "-shm"]) rmSync(to + x, { force: true });
      renameSync(part, to);
      if (RECORDS.includes(f)) mended.push(f);
    } catch (e) { console.error("backup: " + f + ": " + String(e).slice(0, 200)); }
  }
  // A database that was put in place of a broken one is opened by a new service.
  if (mended.some((f) => f.endsWith(".sqlite")) && main.get("generation")) main.set("generation", randomUUID());
  main.set("backup-last", { at: now, to: c.at, other: other.map((d) => d.ref), mended } satisfies Last);
  main.event("*", "back");
  return { ...(before ? { before: before.id } : {}), other, mended };
}

/** A broken database is kept beside, for whoever may still get something out of it. */
const putAside = (path: string): void => { const at = Date.now(); for (const x of ["", "-wal", "-shm"]) if (existsSync(path + x)) renameSync(path + x, path.replace(/\.sqlite$/, ".broken-" + at + ".sqlite") + x); };
/** The desk, also where its database is broken: that is put aside then, so that a copy can take its place. */
export function deskAnyway(open: () => Desk, env: NodeJS.ProcessEnv = process.env): Desk {
  const path = placeIn(env, "home/oncall/desk.sqlite");
  if (existsSync(path) && !sound(path)) putAside(path);
  return open();
}
/** Beside the service: one copy a day. */
export async function followBackup(main: Desk, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  while (!main.stopping) {
    try { dailyCopy(env); main.set("backup-failed", null); } catch (e) { main.set("backup-failed", Date.now()); console.error("backup: " + String(e).slice(0, 200)); }
    for (let i = 0; i < 360 && !main.stopping; i++) await Bun.sleep(5_000);
  }
}
/** For the app. */
export const backupPage = (main: () => Desk, env: NodeJS.ProcessEnv = process.env): Backups => ({
  view(l) {
    const desk = main(), last = desk.get<Last | null>("backup-last"), mine = parseVersion(version), all = [desk, ...desk.others], iso = (at: number) => new Date(at).toISOString();
    return {
      ...(typeof desk.get("backup-failed") === "number" ? { failed: true } : {}),
      list: copies(env).map((c) => { const its = parseVersion(c.version); return { id: c.id, at: iso(c.at), why: c.why, version: c.version, ...(c.missed.length > 0 ? { gaps: true } : {}), ...(mine && its && compareVersions(mine, its) < 0 ? { newer: true } : {}) }; }),
      ...(last && Date.now() - last.at < 864e5 ? { last: { at: iso(last.at), to: iso(last.to), other: last.other.flatMap((r) => all.find((d) => d.ref === r)?.called(l) ?? []) } } : {}),
    };
  },
  back(id) { goBack(main(), id, env); },
  forget() { forgetCopies(env); },
});

const words: Record<Locale, { none: string; why: Record<Copy["why"], string>; gaps: string; how: string; usage: string; typed: string; ask: (when: string) => string; done: string; undo: (id: string) => string; other: (app: string) => string; no: Record<NoWay, string>; same: string }> = {
  en: { none: "No copies yet. The first is made once on-call runs.", why: { day: "daily", update: "before an update", back: "before going back" }, gaps: "part of it could not be read", how: "Go back to one: shikigami backup back <id>", usage: "Usage: shikigami backup | shikigami backup back <id>", typed: "Going back is for the user to do: in the Shikigami app, or in a terminal of their own",
    ask: (w) => "Go back to " + w + "? Covered chats, settings, people and follow-ups become what they were. Everything is paused afterwards. [y/N] ", done: "Done. Everything is paused: go on with shikigami oncall resume", undo: (id) => "To undo it: shikigami backup back " + id, other: (a) => a + " was left as it is, another account is signed in there now. It is paused too", no: { gone: "That copy is not there or cannot be read. Nothing was changed", newer: "That copy is from a newer Shikigami. Update first. Nothing was changed", copy: "What is there now could not be copied first, so nothing was changed" }, same: "Nothing was changed" },
  zh: { none: "还没有备份。值班开起来以后会存第一份。", why: { day: "每天一份", update: "更新前", back: "恢复前" }, gaps: "有一部分没读到", how: "恢复到某一份：shikigami backup back <编号>", usage: "用法: shikigami backup | shikigami backup back <编号>", typed: "恢复要用户本人来做，在式神 App 里点，或者在自己的终端里运行",
    ask: (w) => "恢复到 " + w + "？接管、设置、人脉和跟进会变回那时的样子，恢复后全部暂停。[y/N] ", done: "已恢复，现在全部暂停。继续值班：shikigami oncall resume", undo: (id) => "想退回去：shikigami backup back " + id, other: (a) => a + " 没有动，现在登录的是另一个账号。它也暂停了", no: { gone: "这份备份不在了，或者读不出来。什么都没动", newer: "这份备份来自更新的式神，先更新再恢复。什么都没动", copy: "没能先给现在的数据留一份，所以什么都没动" }, same: "什么都没动" },
  ja: { none: "バックアップはまだありません。当番が動き始めると最初の 1 つを作ります。", why: { day: "毎日", update: "更新の前", back: "復元の前" }, gaps: "一部を読み取れませんでした", how: "復元する: shikigami backup back <番号>", usage: "使い方: shikigami backup | shikigami backup back <番号>", typed: "復元はご本人が行ってください。式神アプリか、ご自分のターミナルでできます",
    ask: (w) => w + " に戻しますか？対応するチャット、設定、人の情報、フォローアップがその時の状態に戻り、すべて一時停止になります。[y/N] ", done: "復元しました。すべて一時停止中です。再開: shikigami oncall resume", undo: (id) => "取り消す: shikigami backup back " + id, other: (a) => a + " は別のアカウントでログイン中のため、そのままです。こちらも一時停止しました", no: { gone: "そのバックアップがないか、読み取れません。何も変更していません", newer: "新しい版の式神で作ったバックアップです。先に更新してください。何も変更していません", copy: "今のデータを先に保存できなかったため、何も変更していません" }, same: "何も変更していません" },
  es: { none: "Aún no hay copias. La primera se hace cuando la guardia esté en marcha.", why: { day: "diaria", update: "antes de actualizar", back: "antes de restaurar" }, gaps: "una parte no se pudo leer", how: "Volver a una: shikigami backup back <id>", usage: "Uso: shikigami backup | shikigami backup back <id>", typed: "Restaurar le toca al usuario: en la app Shikigami o en su propia terminal",
    ask: (w) => "¿Volver a " + w + "? Los chats cubiertos, los ajustes, las personas y los seguimientos quedarán como entonces, y todo en pausa. [y/N] ", done: "Hecho. Todo está en pausa; para seguir: shikigami oncall resume", undo: (id) => "Para deshacerlo: shikigami backup back " + id, other: (a) => a + " queda como está: ahora hay otra cuenta. También está en pausa", no: { gone: "Esa copia no está o no se puede leer. No se cambió nada", newer: "Esa copia es de un Shikigami más nuevo. Actualiza primero. No se cambió nada", copy: "No se pudo guardar antes lo que hay ahora, así que no se cambió nada" }, same: "No se cambió nada" },
};
export const notBack = (e: NotBack, l: Locale): string => words[l].no[e.why];
const when = (at: number): string => new Date(at).toLocaleString("sv").slice(0, 16);

/** `shikigami backup`. person: somebody sits at this terminal, and no session runs it. */
export function backupCommand(open: () => Desk, args: string[], l: Locale, io: { person: boolean; ask: (q: string) => string | null; say: (s: string) => void }, env: NodeJS.ProcessEnv = process.env): number {
  const w = words[l], list = copies(env);
  if (args.length === 0) {
    io.say(list.length === 0 ? w.none : [...list.map((c) => [c.id, when(c.at), w.why[c.why], c.version, ...(c.missed.length > 0 ? [w.gaps] : [])].join("  ")), "", w.how].join("\n"));
    return 0;
  }
  const c = list.find((x) => x.id === args[1]);
  if (args[0] !== "back" || args.length !== 2) { io.say(w.usage); return 1; }
  if (!io.person) { io.say(w.typed); return 1; }
  if (!c) { io.say(w.no.gone); return 1; }
  if (!/^(?:y|yes|是|好|はい|s|sí|si)$/i.test(io.ask(w.ask(when(c.at)))?.trim() ?? "")) { io.say(w.same); return 1; }
  const main = open();
  try {
    const r = goBack(main, c.id, env);
    io.say([w.done, ...r.other.map((d) => w.other(d.called(l))), ...(r.before ? [w.undo(r.before)] : [])].join("\n"));
    return 0;
  } catch (e) { if (!(e instanceof NotBack)) throw e; io.say(w.no[e.why]); return 1; }
}
