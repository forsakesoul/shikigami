// The notes on the page of memory (src/notes.ts) beside on-call, and the one reminder that they are only on this computer.
import { localeOf, type Locale } from "../i18n.ts";
import { Notes, notesDeps } from "../notes.ts";
import { forgetNotesDir } from "./lark/memory.ts";
import type { NotesPage } from "./lark/oncall-app.ts";
import { tell } from "./lark/notify.ts";
import type { Desk } from "./lark/oncall.ts";

const DAYS_MS = 5 * 86_400_000;
const text: Record<Locale, { title: string; text: (n: number) => string }> = {
  zh: { title: "笔记只在这台电脑上", text: (n) => "AI 替你记的 " + n + " 条笔记没有别的备份。想留一份，可以在记忆页接上你自己的私有仓库。只提醒这一次。" },
  en: { title: "Your notes are only on this computer", text: (n) => "There is no other copy of what your AI noted (" + n + "). To keep one, connect a private repository of yours on the Memory page. This is said only once." },
  ja: { title: "メモはこのパソコンにしかありません", text: (n) => "AI が残したメモ " + n + " 件には控えがありません。残したいときは、記憶ページで自分の非公開リポジトリにつなげます。お知らせは今回だけです。" },
  es: { title: "Tus notas solo están en este equipo", text: (n) => "No hay otra copia de lo que anotó tu IA (" + n + "). Para tenerla, conecta un repositorio privado tuyo en la página Memoria. Solo se avisa esta vez." },
};
/** Once, some days after there was the first note. */
export async function remindNotes(desk: Desk, notes: Pick<Notes, "alone">, now = Date.now()): Promise<void> {
  const was = desk.get<{ since?: number; told?: true } | null>("notes-alone");
  if (was?.told) return;
  const n = await notes.alone();
  if (n === 0) { if (was) desk.set("notes-alone", null); return; }
  if (was?.since === undefined) { desk.set("notes-alone", { since: now }); return; }
  if (now - was.since < DAYS_MS) return;
  const w = text[localeOf(desk.get("locale"))];
  desk.set("notes-alone", { ...was, told: true });
  await tell(desk, w.text(n), { id: "notes-alone", tier: "fyi", title: w.title, open: { page: "memory" } }, now);
}
export function notesPage(desk: Desk, env: NodeJS.ProcessEnv = process.env): NotesPage {
  const notes = new Notes(notesDeps(env, forgetNotesDir), env);
  return Object.assign(notes, { remind: () => remindNotes(desk, notes) });
}
