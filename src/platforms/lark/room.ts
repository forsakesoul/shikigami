// Where a session opened for a chat starts. Claude Code asks in a folder it does not know whether to trust it, and the
// session waits at that question for as long as nobody is at the Mac. A folder that is trusted is used as it is. The home
// folder, and a project not confirmed yet, make way for one folder of our own, which the user confirms once. Whether a folder is trusted is only read here: the
// answer is the user's.
import { mkdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promptLocale, type Locale } from "../../i18n.ts";
import { deskDir, rulesOf } from "./desk.ts";
import { clear, tell } from "./notify.ts";
import type { Desk } from "./oncall.ts";
import type { Exec } from "./oncall-jump.ts";

/** What the user has to choose, for the folder and for one that --add-dir names. The other answer closes the session, and it is the one that Enter takes. */
const YES = ["Yes, I trust this folder", "Yes, add it"];
/** Without the project's settings, those of the folder itself count for nothing: "always allow" said in one chat must not hold in the next. */
const OWN = ["--setting-sources", "user"];

let seen: { path: string; stamp: string; dirs: Set<string> } | undefined;
function trustedDirs(home: string): Set<string> {
  const path = join(home, ".claude.json");
  try {
    const { mtimeMs, size } = statSync(path), stamp = mtimeMs + ":" + size;
    if (seen?.path !== path || seen.stamp !== stamp) {
      const { projects = {} } = JSON.parse(readFileSync(path, "utf8")) as { projects?: Record<string, { hasTrustDialogAccepted?: unknown }> };
      seen = { path, stamp, dirs: new Set(Object.keys(projects).filter((d) => projects[d]?.hasTrustDialogAccepted === true)) };
    }
    return seen.dirs;
  } catch { return new Set(); }
}
const real = (dir: string): string => { try { return realpathSync(resolve(dir)); } catch { return resolve(dir); } };
/** Claude Code opens there without a question (tried with 2.1): the folder or one above it is trusted. It never remembers a yes for the home folder. */
export function trusted(dir: string, home = homedir()): boolean {
  const dirs = trustedDirs(home), top = real(home);
  for (const from of new Set([resolve(dir), real(dir)])) {
    for (let at = from; at !== dirname(at); at = dirname(at)) if (at !== top && at !== resolve(home) && (dirs.has(at) || dirs.has(at.replaceAll("\\", "/")))) return true;
  }
  return false;
}

/** The home folder is no project, and a yes for it is not remembered. */
export const noProject = (dir: string): boolean => [real(homedir()), dirname(real(dir))].includes(real(dir));
/** The options of a session in our own folder, with what the project forbids or wants asked. Undefined when that cannot be carried over.
 * Not --add-dir: for a project that is not trusted Claude Code asks about that too, at every start (tried with 2.1). */
export function argsFor(project: string): string[] | undefined {
  try {
    const { left, ...permissions } = rulesOf(real(project));
    return left.length > 0 ? undefined : [...OWN, "--settings", JSON.stringify({ autoMemoryEnabled: false, permissions })];
  } catch { return undefined; }
}
/** The folder the user should confirm next: the project, where a yes lasts and brings its instructions, or else our own. */
export const unconfirmed = (project: string): string | undefined => [...(noProject(project) ? [] : [project]), deskDir(process.env)].find((d) => !trusted(d));
export interface Room { cwd: string; args: string[]; /** Where it is not the project itself. */ project?: string }
export function roomFor(project: string, host: string): Room {
  const cwd = deskDir(process.env);
  // With neither confirmed it asks in any case, and then better about the project.
  const args = host !== "claude" || trusted(project) || (!noProject(project) && !trusted(cwd)) ? undefined : argsFor(project);
  if (args === undefined) return { cwd: project, args: [] };
  mkdirSync(cwd, { recursive: true, mode: 0o700 });
  return { cwd, args, project };
}
/** For the end of the first prompt: the project's instructions are not loaded in our folder. */
export const readFirst = (room: Room, lang: Locale): string => room.project === undefined || noProject(room.project) ? "" : promptLocale(lang) === "zh"
  ? "\n\n项目在 " + room.project + "。它的规则没有自动加载，但照样有效：动手前先读那里的 CLAUDE.md（没有就读 AGENTS.md）。"
  : "\n\nThe project is in " + room.project + ". Its rules are not loaded by themselves, and they still hold: read CLAUDE.md there first, or else AGENTS.md.";

/** What asks the question and closes by itself after a yes. */
export const confirmCommand = ["claude", ...OWN, "/exit"];

const KEY = "at-door:", SHOWS_MS = 2 * 60_000;
type Door = { host?: "claude" | "codex"; block: string; cwd: string; name: string; at: number };
/** A session was opened in a folder that is not trusted: the service looks whether it stands at the question. */
export function atDoor(desk: Desk, chat: string, door: Omit<Door, "at">): void { if (door.host === "codex" || !trusted(door.cwd)) desk.set(KEY + chat, { ...door, at: Date.now() } satisfies Door); }

const words: Record<Locale, { title: string; body: string; text: (name: string) => string }> = {
  zh: { title: "会话在等你确认文件夹", body: "点开那个标签，选「Yes」开头的那项，回车", text: (n) => "「" + n + "」的会话停在 Claude Code 的确认页，还没开始干活。到 Mac 上打开那个标签，选「Yes」开头的那项，回车。" },
  en: { title: "A session waits for you to confirm a folder", body: "Click to open its tab, choose the answer that begins with Yes and press Enter", text: (n) => "The session for " + n + " stands at a question of Claude Code and has not begun. Open its tab on the Mac, choose the answer that begins with Yes and press Enter." },
  ja: { title: "セッションがフォルダーの確認を待っています", body: "タブを開いて Yes で始まる項目を選び、Enter を押してください", text: (n) => "「" + n + "」のセッションが Claude Code の確認画面で止まっていて、まだ始まっていません。Mac でそのタブを開き、Yes で始まる項目を選んで Enter を押してください。" },
  es: { title: "Una sesión espera que confirmes una carpeta", body: "Haz clic para abrir su pestaña, elige la respuesta que empieza por Yes y pulsa Intro", text: (n) => "La sesión de " + n + " está parada en una pregunta de Claude Code y no ha empezado. Abre su pestaña en el Mac, elige la respuesta que empieza por Yes y pulsa Intro." },
};
// Codex decides folder and hook trust independently of Claude. Never choose for the user.
const codexWords: typeof words = {
  zh: { title: "Codex 等你确认", body: "打开标签，检查文件夹或钩子后再决定", text: n => "「" + n + "」的 Codex 会话正在等你检查文件夹或钩子。请在 Mac 的会话标签里决定是否信任。" },
  en: { title: "Codex needs your decision", body: "Open the tab to review the folder or hooks", text: n => "Codex is waiting in the tab for " + n + ". Review the folder or hooks on your Mac before deciding whether to trust them." },
  ja: { title: "Codex が確認を待っています", body: "タブでフォルダやフックを確認してください", text: n => "「" + n + "」の Codex が待っています。Mac のタブでフォルダやフックを確認し、信頼するか決めてください。" },
  es: { title: "Codex espera tu decisión", body: "Abre la pestaña para revisar la carpeta o los hooks", text: n => "Codex espera en la pestaña de " + n + ". Revisa la carpeta o los hooks en el Mac antes de decidir si confías en ellos." },
};
/** Whether the question is on the screen of this tab; null when the tab is gone. */
export async function asks(block: string, run: Exec, codex = false): Promise<boolean | null> {
  const screen = await run("rex", "block", "capture", "-b", block, "-s", block, "--unwrap");
  if (screen === null) return null;
  const text = screen.replace(/\s+/g, " ");
  if (codex) return (text.includes("Trust this folder?") && text.includes("Trust and continue") && text.includes("Back to Agent Command Center")) ||
    (text.includes("Hooks need review") && text.includes("Review hooks") && text.includes("Continue without trusting"));
  return text.includes("No, exit") && YES.some((x) => text.includes(x));
}
export const tellDoor = (main: Desk, lang: Locale, id: string, name: string, block: string, codex = false): Promise<void> => {
  const w = (codex ? codexWords : words)[lang];
  return tell(main, w.text(name), { id, tier: "fault", title: w.title, body: w.body, open: { block } });
};
/** One look of the service at the sessions that were opened in a folder not trusted then. */
export async function lookAtDoors(main: Desk, desk: Desk, lang: Locale, run: Exec, now = Date.now()): Promise<void> {
  for (const { k, v } of desk.db.query("select k,v from local where k glob '" + KEY + "*'").all() as { k: string; v: string }[]) {
    const door = JSON.parse(v) as Door, id = "door:" + door.block, codex = door.host === "codex", at = await asks(door.block, run, codex);
    const waiting = codex || !trusted(door.cwd);
    if (at === true && waiting) { await tellDoor(main, lang, id, door.name, door.block, codex); continue; }
    // Not there yet, unless it has been long enough.
    if (at === false && waiting && now - door.at < SHOWS_MS) { if (codex) clear(main, id); continue; }
    desk.db.run("delete from local where k=? and v=?", [k, v]);
    clear(main, id);
  }
}
