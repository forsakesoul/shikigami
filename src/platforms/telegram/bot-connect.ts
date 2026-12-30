// Connecting the bot of the front desk, one step at a time: what it means, the token from BotFather, and the group. The
// service hears of the group; this only looks at what it noted. The token is in no answer, error or log.
import { ChannelError, type Why } from "../../front/channel.ts";
import type { FrontDesk } from "../../front/desk.ts";
import { frontTexts } from "../../front/words.ts";
import type { Locale } from "../../i18n.ts";
import type { Step } from "../step.ts";
import { accountOf, botCall, forgetBot, readBot, TOKEN, writeBot, type Bot } from "./bot.ts";

const FATHER = "https://t.me/BotFather";
/** So long nobody waits for a group, and so long the service may be silent before it counts as off: longer than one long poll. */
const LIMIT = 10 * 60_000, SILENT = 60_000;

/** Asks Telegram whose token it is and keeps it. It does not take a bot away from another program. */
export async function adoptBot(d: FrontDesk, token: string, fetchImpl: typeof fetch): Promise<Bot | Why | "used"> {
  try {
    const me = (await botCall(token, "getMe", {}, fetchImpl)) as { id?: unknown; username?: unknown; first_name?: unknown } | null;
    if (typeof me?.id !== "number" || typeof me.username !== "string") return "no";
    const hook = (await botCall(token, "getWebhookInfo", {}, fetchImpl)) as { url?: unknown } | null;
    if (typeof hook?.url === "string" && hook.url !== "") return "used";
    const bot: Bot = { token, id: String(me.id), username: me.username, name: String(me.first_name ?? "") };
    writeBot(d.env, bot);
    d.begin(accountOf(bot));
    return bot;
  } catch (e) { return e instanceof ChannelError ? e.why : "line"; }
}
/** Whether somebody else listens is only known once the service does. */
export const whyNot = (l: Locale, why: Why | "used"): string => { const t = frontTexts[l]; return why === "key" ? t.refused : why === "used" || why === "taken" ? t.used : why === "line" ? t.line : t.other; };

export class BotSignIn {
  private began = 0;
  constructor(private d: FrontDesk, private fetchImpl: typeof fetch = fetch) {}
  async step(key: string, field: string | undefined, l: Locale): Promise<Step> {
    const t = frontTexts[l], bot = readBot(this.d.env);
    switch (field) {
      case "start": return { done: false, text: t.agree, next: "agree" };
      case "agree": return this.token(l);
      case "key": {
        const token = key.trim();
        if (!new RegExp("^" + TOKEN + "$").test(token)) return this.token(l, t.bad);
        const got = await adoptBot(this.d, token, this.fetchImpl);
        return typeof got === "string" ? this.token(l, whyNot(l, got)) : this.group(got, l);
      }
      case "again": case "group": return bot ? this.group(bot, l) : this.token(l);
      case "wait": return bot ? this.look(bot, l) : this.token(l);
      case "later": return { done: true, text: t.ready };
    }
    if (field?.startsWith("take:")) {
      const id = field.slice(5), g = this.d.state().groups.find((x) => x.id === id);
      return g && this.d.cover(id, true) ? { done: true, text: t.done(g.name) } : { done: false, text: t.late, next: "again" };
    }
    return { done: false, text: "" };
  }
  private token(l: Locale, wrong?: string): Step {
    const t = frontTexts[l];
    return { done: false, text: t.father, next: "key", ask: [{ label: t.token, secret: true, like: TOKEN }], link: { url: FATHER, label: t.open }, ...(wrong ? { wrong } : {}) };
  }
  private group(bot: Bot, l: Locale): Step {
    const t = frontTexts[l];
    this.began = this.d.now();
    return { done: false, text: t.group(bot.username), next: "wait", link: { url: "https://t.me/" + bot.username + "?startgroup=desk", label: t.add }, button: t.added };
  }
  private look(bot: Bot, l: Locale): Step {
    const t = frontTexts[l], s = this.d.state(), now = this.d.now();
    if (s.trouble && s.trouble.why !== "slow") return { done: false, text: whyNot(l, s.trouble.why), next: "again" };
    const g = s.groups.filter((x) => !x.on && !x.gone).sort((a, b) => b.seen - a.seen)[0];
    if (g) return { done: false, text: t.found(g.name), next: "take:" + g.id, button: t.take, also: { label: t.later, next: "later" } };
    if (now - Math.max(this.began, s.looked ?? 0) > SILENT) return { done: false, text: t.off, next: "again" };
    if (now - this.began > LIMIT) return { done: false, text: t.late, next: "again" };
    return { done: false, text: t.wait, next: "wait" };
  }
}
/** Nobody listens or answers any more, and nothing of it is kept here. */
export function dropBot(d: FrontDesk): void { forgetBot(d.env); d.erase(); }
