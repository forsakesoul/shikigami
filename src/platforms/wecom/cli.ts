// `shikigami wecom …`: what the app's page of WeCom does, without the app. Nothing here sends.
import type { Locale } from "../../i18n.ts";
import { Wecom } from "./desk.ts";
import type { State } from "./state.ts";
import { wecomTexts } from "./words.ts";

export const WECOM_SPEC = { value: [], bool: [] } as const;

function standing(d: Wecom, lang: Locale) {
  const s = d.state(), w = wecomTexts(lang), trouble = d.installed() ? s.trouble?.reason : "no_cli";
  return {
    on: s.on, beta: true, looked: s.looked ? new Date(s.looked).toISOString() : null, waiting: s.items.length, groups: s.chats.filter((c) => c.on).map((c) => c.name),
    ...(trouble ? { trouble: w.trouble[trouble] } : {}), ...(s.found === "none" ? { next: w.none, switches: w.steps, still: w.still } : s.found === "reminder" ? { next: w.reminder } : {}), note: w.note,
  };
}
const order = (s: State) => [...s.items].sort((a, b) => a.at - b.at);

export async function cmdWecom(parsed: { positional: string[]; flags: Map<string, string | true> }, lang: Locale, d: Wecom): Promise<void> {
  const [op = "status", ...rest] = parsed.positional, w = wecomTexts(lang), say = (x: unknown) => console.log(JSON.stringify(x, null, 2));
  const group = (name: string): string => {
    const all = d.state().chats.filter((c) => c.group !== false), same = all.filter((c) => c.name === name || c.chat === name), found = same.length > 0 ? same : all.filter((c) => c.name.toLowerCase().includes(name.toLowerCase()));
    if (name === "" || found.length === 0) throw Error(w.noGroup(name));
    if (found.length > 1) throw Error(w.several(found.slice(0, 8).map((c) => c.name + " (" + c.chat + ")").join(", ")));
    return found[0]!.chat;
  };
  const line = [op, ...rest].join(" "), alone = rest.length === 0;
  if (parsed.flags.size === 0) {
    if (op === "status" && alone) return say(standing(d, lang));
    if ((op === "on" || op === "off") && alone) { d.turn(op === "on"); if (op === "on") await d.look(); return say(standing(d, lang)); }
    if (op === "check" && alone) { await d.look(true); return say(standing(d, lang)); }
    if (op === "groups" && alone) return say(d.state().chats.filter((c) => c.group !== false).map((c) => ({ id: c.chat, name: c.name, on: c.on === true })));
    const cover = /^cover group (.+)$/.exec(line), back = /^take back (.+)$/.exec(line);
    if (cover) { d.cover(group(cover[1]!.trim()), true); return say(standing(d, lang)); }
    if (back) { d.cover(group(back[1]!.trim()), false); return say(standing(d, lang)); }
    if (op === "waiting" && alone) {
      const s = d.state();
      return say(order(s).map((i, n) => ({ n: n + 1, chat: s.chats.find((c) => c.chat === i.chat)?.name ?? "", at: new Date(i.at).toISOString(), messages: i.lines.map((l) => ({ from: l.from, text: l.kind ? "[" + l.kind + "]" + (l.text ? " " + l.text : "") : l.text })), draft: i.draft ?? null, ...(i.why ? { why: i.why } : {}), ...(i.copied ? { copied: true } : {}) })));
    }
    if (op === "done" && rest.length === 1) {
      const i = /^[1-9]\d{0,2}$/.test(rest[0]!) ? order(d.state())[Number(rest[0]) - 1] : undefined;
      if (!i || !d.done(i.chat)) throw Error(w.noNumber);
      return say(standing(d, lang));
    }
  }
  throw Error(w.usage);
}
