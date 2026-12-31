// Who does what is learned from every chat app (know.ts), in one queue. Beside Lark only chats are read that the user handed over to
// on-call, or whose people they agreed to be learned about (friends.ts, sweep.ts), and nothing about anybody of private life.
import { messageTime } from "../../wake.ts";
import { wroteHere } from "../oncall-gate.ts";
import type { LarkMessage } from "./chat.ts";
import { ME } from "./card.ts";
import { friends, mayAsk, personal, sweepKey } from "./friends.ts";
import { larkReader, MESSAGES, paused, type Reader } from "./know.ts";
import type { Target } from "./oncall-policy.ts";
import type { Desk } from "./oncall.ts";
import { appOf, hiddenApp, keyOf } from "./people.ts";

/** Of the other apps only the chats that on-call covers: nothing is asked of all chats at once. Paused, none. */
export function covered(main: Desk, desk: Desk): Target[] {
  const p = desk.plan();
  if (!p || paused(main, desk)) return [];
  const all = p.allSince > 0 ? desk.rooms().map((r) => r.target).filter((t) => desk.available(p, t)) : [];
  return [...new Map([...all, ...(Object.values(p.targets) as Target[])].map((t) => [t.chat, t])).values()];
}
/** The chats of one app that duties may be read out of. For those the user named, what they were told holds: once a day at most, and for all of WeChat so many questions a day, about those talked with most only. */
function open(main: Desk, desk: Desk, now = Date.now()): Target[] {
  if (!desk.plan() || paused(main, desk) || hiddenApp(main, desk.app)) return [];
  const swept = main.get<{ on?: boolean } | null>(sweepKey(desk.app))?.on === true && mayAsk(main, now);
  const named = friends(main).filter((f) => appOf(f.key) === desk.app && desk.holds(f.chat) && (!f.auto || (swept && !f.far)) && now - (main.get<number | null>("learned:" + keyOf(desk.app, f.chat)) ?? 0) > 86_400_000).map((f): Target => ({ scope: "person", chat: f.chat, peer: f.peer ?? f.key.slice(desk.app.length + 1), name: f.name, since: 0 }));
  return [...new Map([...named, ...covered(main, desk)].map((t) => [t.chat, t])).values()].filter((t) => t.scope === "group" || !personal(main, keyOf(desk.app, t.peer ?? t.chat)));
}

/** All apps as one. A chat beside Lark goes by app:chat and a person there by their key; the user is ME, and what an AI may have written for them is marked. */
export function everyReader(main: Desk, lark: Reader = larkReader(main), env: NodeJS.ProcessEnv = process.env): Reader {
  return { ...lark,
    async chats(since, to) {
      const out = main.plan() && !hiddenApp(main, "lark") ? await lark.chats(since, to) : [];
      // The way back through the year is for Lark, where the user asked for it.
      return to !== undefined ? out : [...out, ...main.others.flatMap((d) => open(main, d).map((t) => ({ chat: keyOf(d.app, t.chat), name: t.name })))];
    },
    async read(chat, since, to) {
      const app = appOf(chat);
      if (app === "lark") return hiddenApp(main, "lark") ? [] : lark.read(chat, since, to);
      const id = chat.slice(app.length + 1), desk = main.others.find((d) => d.app === app && d.holds(id)), t = desk && open(main, desk).find((x) => x.chat === id);
      if (!desk || !t) return []; // taken back since
      if (!desk.api.owner) desk.ready();
      const me = desk.api.owner, api = desk.api;
      const rows = api.past ? await api.past(id, 1000) : t.scope === "group" ? await api.inGroup!(id, since) : (await api.since!(id, since, t.peer)).messages;
      if (api.owner !== me) throw Error("Another account");
      return rows.filter((m) => m.sender?.id && ["user", undefined].includes(m.sender.sender_type) && (m.sender as { is_agent?: boolean }).is_agent !== true && (messageTime(m) ?? 0) > since).slice(0, MESSAGES).map((m): LarkMessage => {
        const mine = m.sender!.id === me;
        // WeChat does not tell what a session sent from what the user typed: there nothing of theirs is proof.
        const ai = mine && (app === "wechat" || lark.agent(m) || desk.fromHere(id, m) || wroteHere(env, app, m.content ?? ""));
        return { ...m, ...(ai ? { marked: true } : {}), sender: { ...m.sender, id: mine ? ME : keyOf(app, t.scope === "person" ? t.peer ?? id : m.sender!.id!), ...(!mine && t.scope === "person" ? { name: t.name } : {}) } } as LarkMessage;
      });
    },
    changed: (m) => m.sender?.id !== ME && lark.changed?.(m) === true,
  };
}
