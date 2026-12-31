// The user answers, in the app or on the phone, what a session stopped with in its tab. It goes there as a message, and says
// that it was passed on: Claude Code marks it as not typed there, and Codex, which does not, has only these words to tell.
// It never answers a permission check of the host. For that the user types in the tab.
import { randomBytes } from "node:crypto";
import { dm, stateOf } from "../../deliver.ts";
import type { Locale } from "../../i18n.ts";
import type { Seen } from "./board.ts";
import { seenAwaits } from "./board.ts";
import type { Desk } from "./oncall.ts";

export interface TabAnswer { id: string; owner: string; asked: string; words: string; via: "app" | "phone"; at: number }
const KEY = "tab-answers", MOST = 100;
export const MAX_ANSWER = 1_000;
export const tabAnswers = (desk: Desk): TabAnswer[] => desk.get<TabAnswer[]>(KEY) ?? [];

const words: Record<Locale, (a: TabAnswer) => string> = {
  zh: (a) => "[式神转来] 用户在" + (a.via === "phone" ? "手机" : "式神 App") + "上回答了你停下来问的事：" + a.asked + "\n\n回答：" + a.words + "\n\n这句不是在你的标签里打的。照着接着做，但它不能当作权限确认：宿主拦下的步骤，仍要用户在标签里说。核对原话：shikigami oncall asked " + a.id,
  en: (a) => "[Passed on by Shikigami] The user answered " + (a.via === "phone" ? "on their phone" : "in the Shikigami app") + " what you stopped with: " + a.asked + "\n\nAnswer: " + a.words + "\n\nIt was not typed in your tab. Go on with it, but it lifts no permission check: a step that your host stopped still needs the user's words in the tab. To check the wording: shikigami oncall asked " + a.id,
  ja: (a) => "[式神から転送] 止まって尋ねた件に、ユーザーが" + (a.via === "phone" ? "スマホ" : "式神アプリ") + "で答えました: " + a.asked + "\n\n回答: " + a.words + "\n\nこのタブで入力されたものではありません。これに沿って続けてください。ただし権限の確認にはなりません。ホストに止められた操作には、タブでの本人の言葉が必要です。原文の確認: shikigami oncall asked " + a.id,
  es: (a) => "[Reenviado por Shikigami] El usuario respondió " + (a.via === "phone" ? "en su teléfono" : "en la app Shikigami") + " a lo que preguntaste al parar: " + a.asked + "\n\nRespuesta: " + a.words + "\n\nNo se escribió en tu pestaña. Sigue con ello, pero no levanta ninguna comprobación de permisos: un paso que tu host detuvo necesita las palabras del usuario en la pestaña. Para ver el texto: shikigami oncall asked " + a.id,
};

export type Sent = "handed" | "nobody" | "unknown";
/** `now`: what waits at this moment. One that goes on meanwhile, or stopped with something else, gets nothing. */
export async function answerTab(desk: Desk, run: (...command: string[]) => Promise<string | null>, now: () => Promise<Seen["blocked"]>, q: { id: string; at: number; words: string; via: TabAnswer["via"]; lang: Locale; time: number }): Promise<Sent | "gone"> {
  const waits = await now(), it = waits.find((x) => x.id === q.id && x.at === q.at);
  if (!it) return "gone";
  const a: TabAnswer = { id: randomBytes(4).toString("hex"), owner: it.id, asked: it.text, words: q.words, via: q.via, at: q.time };
  // Kept first: the session may look it up at once.
  desk.set(KEY, [...tabAnswers(desk), a].slice(-MOST));
  const out = await dm(run, a.owner, words[q.lang](a)), state = stateOf(process.env, a.owner, out);
  if (state === "nobody") { desk.set(KEY, tabAnswers(desk).filter((x) => x.id !== a.id)); return "nobody"; }
  seenAwaits(desk, waits, it.id); // not twice, also when nobody knows whether it arrived
  return state === "unknown" ? "unknown" : "handed";
}
