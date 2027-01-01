// What others said they would do, as read in the notes of a meeting: on the list of what waits for somebody, though no session
// noted it. Whoever reads it names it by a ref of their own. The user is reminded once when it was due; nobody else is written to.
import { localeOf, type Locale } from "../../i18n.ts";
import { clean, finished, items, put, type Item } from "./board.ts";
import { tell } from "./notify.ts";
import type { Desk } from "./oncall.ts";

/** ref: such as "meeting:<id>:<n>". who: their name, key: of their account under People. due: in ms. source: which meeting. quote: the words there. */
export interface Pledge { ref: string; who: string; key?: string; what: string; due?: number; source: string; quote?: string }
const of = (desk: Desk, ref: string): Item | undefined => items(desk).find((x) => x.seen?.ref === ref);

/** Puts it on the list, or brings it up to date. over: it was ticked off within the last 30 days, and stays off. */
export function promised(desk: Desk, p: Pledge, at = Date.now()): "added" | "changed" | "same" | "over" {
  if (!p.ref.trim() || !p.who.trim() || !p.what.trim() || !p.source.trim() || p.who === "me" || (p.due !== undefined && !Number.isFinite(p.due))) throw Error("ref, who, what and source are needed, and due is a time in ms");
  return desk.db.transaction(() => {
    const old = of(desk, p.ref);
    if (!old && finished(desk).some((x) => x.seen?.ref === p.ref)) return "over" as const;
    const told = old?.seen?.told && old.seen.due === p.due, quote = p.quote && clean(p.quote, 300);
    const seen = { ref: p.ref, ...(p.key ? { key: p.key } : {}), ...(p.due !== undefined ? { due: p.due } : {}), source: clean(p.source, 100), ...(quote ? { quote } : {}), ...(told ? { told: true as const } : {}) };
    if (old && old.what === clean(p.what, 200) && old.waits === clean(p.who, 60) && JSON.stringify(old.seen) === JSON.stringify(seen)) return "same" as const;
    put(desk, old?.id, { what: p.what, waits: p.who, seen }, at);
    return old ? "changed" as const : "added" as const;
  }).immediate();
}
/** Taken off by whoever put it there. Unlike what the user ticked off, it may come back. */
export function unpromised(desk: Desk, ref: string): boolean {
  const x = of(desk, ref);
  return x !== undefined && desk.db.run("delete from local where k=?", ["board:" + x.id]).changes > 0;
}

const words: Record<Locale, (x: Item) => string> = {
  zh: (x) => x.waits + " 在「" + x.seen!.source + "」答应的事到时间了：" + x.what + "。已经好了就在「手上的事」里划掉，式神不会去问对方。",
  en: (x) => x.waits + " said in “" + x.seen!.source + "” that this would be done by now: " + x.what + ". If it is, tick it off under In hand. Shikigami does not ask them.",
  ja: (x) => x.waits + " が「" + x.seen!.source + "」で約束した件の期限です：" + x.what + "。終わっていれば「進行中の件」で完了にしてください。式神から相手には連絡しません。",
  es: (x) => x.waits + " dijo en «" + x.seen!.source + "» que esto estaría listo ya: " + x.what + ". Si lo está, márcalo en «Entre manos». Shikigami no le pregunta.",
};
/** Reminds the user once of what was due. */
export async function remindDue(desk: Desk, at = Date.now()): Promise<void> {
  const l = localeOf(desk.get("locale"));
  for (const x of items(desk)) {
    if (!x.seen || x.seen.due === undefined || x.seen.due > at || x.seen.told) continue;
    put(desk, x.id, { seen: { ...x.seen, told: true } }, x.at);
    await tell(desk, words[l](x), { tier: "fyi", title: x.waits!, open: { page: "home" } }, at).catch(() => {});
  }
}
