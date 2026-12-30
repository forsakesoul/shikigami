// The front desk beside on-call: the service listens for the bot and has drafts written, and the app shows them. Only the
// user sends. Which chat app it is on is settled here and nowhere in front/.
import { asking, type Asker } from "../confined.ts";
import type { Channel } from "../front/channel.ts";
import { ChannelError } from "../front/channel.ts";
import { BACK_MS, CAPS, FrontDesk, type Item, type State } from "../front/desk.ts";
import { caseRound, hub, issueUrl, note, problemOf, publish, webOf, type Hub } from "../front/cases.ts";
import { frontDrafts } from "../front/draft.ts";
import { fileTrouble, Library } from "../front/library.ts";
import { frontTexts } from "../front/words.ts";
import { localeOf } from "../i18n.ts";
import { clear, notices, tell } from "./lark/notify.ts";
import type { Accounts } from "./lark/oncall-app.ts";
import type { Desk } from "./lark/oncall.ts";
import { everythingPaused } from "./paused.ts";
import { botChannel, readBot } from "./telegram/bot.ts";

const CASES_MS = 10_000, DRAFTS_MS = 3_000, IDLE_MS = 5_000, SLOW_MS = 15_000, TOLD_MS = 30 * 60_000, TELL_AFTER = 5;
/** The channel of the bot that is connected now. */
export const channelOf = (env: NodeJS.ProcessEnv, fetchImpl: typeof fetch = fetch): Channel | null => { const bot = readBot(env); return bot && botChannel(bot, fetchImpl); };

/** One look for what came. Gives how long to wait before the next one. */
export async function listen(d: FrontDesk, channel: Channel, signal: AbortSignal): Promise<number> {
  try {
    if (d.state().account !== channel.account) d.begin(channel.account);
    return d.take(channel.account, await channel.news(d.state().mark, signal)) ? 0 : IDLE_MS;
  } catch (e) {
    if (signal.aborted) return 0;
    const why = e instanceof ChannelError ? e.why : "line";
    d.failed(channel.account, why);
    return why === "slow" ? (e as ChannelError).waitMs : why === "key" || why === "taken" ? 60_000 : SLOW_MS;
  }
}

const WAITS = "front-waits", DAY = "front-day", STOPPED = "front-stopped", MISSED = "front-missed";
/** It is the user's turn: there is a draft, or there will be none. */
const turn = (d: FrontDesk, s: State) => s.items.filter((i) => i.state === "unsure" || (i.state === "open" && !i.run && i.why !== "quiet" && (i.draft !== undefined || i.tried !== undefined || d.held(s, i) !== undefined)));
/** One notice for all that waits, and another at most every half hour: strangers must not be able to fill the screen. */
export async function frontTells(main: Desk, d: FrontDesk): Promise<void> {
  const s = d.state(), w = frontTexts[localeOf(main.get("locale"))], open = { page: "front" as const }, now = d.now(), quiet = s.paused || everythingPaused(d.env);
  const waits = quiet ? [] : turn(d, s), newest = waits.reduce<Item | undefined>((a, b) => (a && a.at >= b.at ? a : b), undefined);
  if (!newest) clear(main, WAITS);
  else {
    const up = notices(main).some((n) => n.id === WAITS && n.over === undefined), key = newest.id + ":" + newest.lines.at(-1)!.id;
    if (s.told?.item !== key && (!up || now - (s.told?.at ?? 0) > TOLD_MS)) {
      clear(main, WAITS);
      const title = w.waits(waits.length);
      await tell(main, title, { id: WAITS, tier: "fyi", title, body: s.groups.find((g) => g.id === newest.group)?.name ?? "", open });
      d.change((x) => { x.told = { at: now, item: key }; });
    }
  }
  if (!quiet && s.items.some((i) => i.state === "open" && i.tried === undefined && d.held(s, i) === "day")) await tell(main, w.day(s.cap) + "\n" + w.dayBody, { id: DAY, tier: "fault", title: w.day(s.cap), body: w.dayBody, open });
  else clear(main, DAY);
  const t = s.trouble, why = t && t.why !== "no" && t.why !== "unsure" && (t.why === "key" || t.failures >= TELL_AFTER) ? w.trouble[t.why] : undefined;
  if (why && s.groups.some((g) => g.on)) await tell(main, w.stopped + "\n" + why, { id: STOPPED, tier: "fault", title: w.stopped, body: why, open }); else clear(main, STOPPED);
  if (s.missed && s.groups.some((g) => g.on)) await tell(main, w.stopped + "\n" + w.missed, { id: MISSED, tier: "fault", title: w.stopped, body: w.missed, open }); else clear(main, MISSED);
}

/** Runs in the service of on-call. While it is paused it still listens, because the app keeps messages for a day only; no AI reads them then. */
export function followFront(main: Desk, d = new FrontDesk(), ask: Asker = asking(), fetchImpl: typeof fetch = fetch, h: Hub = hub(d.env)): void {
  const over = new AbortController(), library = new Library(fetchImpl);
  const ready = async (id: string) => { const c = channelOf(d.env, fetchImpl); if (c) await d.auto(c, id); };
  void (async () => {
    while (!main.stopping) {
      try { if (readBot(d.env)) await caseRound(d, h, library, async (to, text) => (await main.exec("ocs", "dm", "--json", "--as", "shikigami", "--", to, text)) !== null, over.signal, ready); } catch { /* the next round */ }
      await Bun.sleep(CASES_MS);
    }
  })();
  void (async () => {
    let channel = null as Channel | null;
    while (!main.stopping) {
      let wait = IDLE_MS;
      try {
        const now = channelOf(d.env, fetchImpl);
        if (now?.account !== channel?.account) channel = now;
        if (channel) wait = await listen(d, channel, over.signal);
      } catch { /* the next look */ }
      if (wait > 0) await Bun.sleep(wait);
    }
  })();
  void (async () => {
    while (!main.stopping) {
      try {
        if (readBot(d.env)) {
          for (const work of frontDrafts(d, ask, localeOf(main.get("locale")), everythingPaused(d.env), over.signal, library, ready, async (i, group, x) => { const p = problemOf(x), repo = d.state().repo; if (p && repo) await note(d, i, group, p, repo, library, ask, over.signal); })) work.catch(() => { /* its time runs out */ });
          await frontTells(main, d);
        } else for (const id of [WAITS, DAY, STOPPED, MISSED]) clear(main, id);
      } catch { /* the next round */ }
      await Bun.sleep(DRAFTS_MS);
    }
    over.abort();
  })();
}

/** Takes github.com/owner/name too. Only one that anybody can read. */
export async function setRepo(d: FrontDesk, text: string, library: Library): Promise<boolean> {
  const repo = text.trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/(?:\.git)?\/*$/, "");
  if (repo !== "" && !(await library.known(repo, AbortSignal.timeout(15_000)).catch(() => false))) return false;
  return d.repo(repo);
}

const iso = (at?: number) => (at ? new Date(at).toISOString() : undefined);
/** What the app's page shows. */
export function frontView(d: FrontDesk) {
  const bot = readBot(d.env), s = d.state(), now = d.now(), today = new Date(now).toDateString();
  return {
    connected: bot !== null, bot: bot ? "@" + bot.username : "", paused: s.paused === true, looked: iso(s.looked), trouble: bot ? s.trouble?.why ?? "" : "", missed: s.missed !== undefined,
    used: s.drafts.filter((x) => new Date(x.at).toDateString() === today).length, cap: s.cap, caps: [...CAPS], level: s.level, files: s.files.map((path) => ({ path, gone: fileTrouble(path) !== undefined })), repo: s.repo ?? "", direct: s.direct === true, fixer: s.fixer ?? "", signedIn: s.gh?.ok === true,
    cases: [...s.cases].sort((a, b) => Number(a.state !== "draft") - Number(b.state !== "draft") || b.at - a.at).slice(0, 100).map((c) => ({ id: c.id, from: c.name, at: iso(c.at), state: c.state, title: c.title, text: c.text, number: c.number ?? c.same?.number ?? 0, same: c.same?.title ?? "", looked: c.looked === true, failed: c.failed === true, auto: c.auto === true, asked: c.asked === true, tag: c.tag ?? "", url: issueUrl(c), web: webOf(c) })),
    groups: s.groups.filter((g) => !g.gone).sort((a, b) => Number(b.on ?? false) - Number(a.on ?? false) || b.seen - a.seen).map((g) => ({ id: g.id, name: g.name, on: g.on === true, all: g.all === true })),
    items: [...s.items].sort((a, b) => Number(a.state === "sent" || a.state === "back") - Number(b.state === "sent" || b.state === "back") || (a.state === "sent" || a.state === "back" ? b.at - a.at : a.at - b.at)).slice(0, 100).map((i) => ({
      id: i.id, group: s.groups.find((g) => g.id === i.group)?.name ?? "", from: i.name, at: iso(i.at), more: i.more === true, state: i.state,
      drafting: i.state === "open" && (i.run !== undefined || (i.tried === undefined && !d.held(s, i) && !s.paused)), draft: i.draft ?? "", marked: i.draft === undefined ? "" : d.marked(i, i.draft),
      basis: (i.from ?? []).map((x) => x.title), auto: i.auto === true, fix: i.fix === true,
      why: i.why ?? (i.state === "open" && i.tried === undefined && !i.run ? d.held(s, i) ?? "" : ""), said: i.said?.text ?? "", saidAt: i.state === "sent" ? iso(i.said?.at) : undefined, back: i.state === "sent" && now - (i.said?.at ?? 0) < BACK_MS,
      lines: i.lines.map((l) => ({ id: l.id, text: l.text, kind: l.kind ?? "", at: iso(l.at) })),
    })),
  };
}

/** The buttons of that page. Whether the app may press them was checked before. */
export function frontPage(d = new FrontDesk(), channel: () => Channel | null = () => channelOf(d.env), library = new Library(), h: Hub = hub(d.env)): Accounts {
  return {
    view() { try { return frontView(d); } catch (e) { console.error(e instanceof Error ? e.message : e); return undefined; } },
    async act(verb, id, text) {
      const to = channel(), did = (ok: boolean) => (ok ? undefined : "gone" as const);
      if (!to) return "gone";
      switch (verb) {
        case "fd-pause": d.pause(true); return undefined;
        case "fd-resume": d.pause(false); return undefined;
        case "fd-cover": return did(d.cover(id, true));
        case "fd-uncover": return did(d.cover(id, false));
        case "fd-cap": return did(d.cap(Number(text)));
        case "fd-level": return did(d.level(text));
        case "fd-file": return d.file(text, true) ? undefined : "failed";
        case "fd-unfile": return did(d.file(text, false));
        case "fd-repo": return (await setRepo(d, text, library)) ? undefined : "failed";
        case "fd-issue": return publish(d, h, id, text);
        case "fd-noissue": return did(d.drop(id));
        case "fd-direct": d.direct(text === "on"); return undefined;
        case "fd-fixer": return did(d.fixer(text));
        case "fd-again": return did(d.again(id));
        case "fd-done": return did(d.done(id));
        case "fd-send": return d.send(to, id, text);
        case "fd-back": return d.takeBack(to, id);
      }
      return "gone";
    },
  };
}
