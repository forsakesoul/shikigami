import { NotSent } from "./oncall-api.ts";
import { hourlyMost, mannerOf } from "./manner.ts";
import type { Desk } from "./oncall.ts";
import type { Locale } from "../../i18n.ts";
import { ownTerminal } from "./own-terminal.ts";
import { setRule } from "./set-by.ts";

const HOUR = 3_600_000;

export function groupLimit(desk: Desk, chat: string): number {
  return desk.get<number | null>("send-limit:" + chat) ?? hourlyMost(mannerOf(desk, chat));
}

export const ownLimit = (desk: Desk, chat: string): number | null => desk.get<number | null>("send-limit:" + chat) ?? null;
/** Null: the default. */
export const setGroupLimit = (desk: Desk, chat: string, to: number | null): void => desk.set("send-limit:" + chat, to);
/** As the user writes it, 1 to 60. */
export const isLimit = (value: string): boolean => /^(?:[1-9]|[1-5][0-9]|60)$/.test(value);

export function changeLimit(desk: Desk, chat: string, value: string, session?: (explicit?: string) => string) {
  if (!ownTerminal(session)) throw Error("Only the user can change this limit in their own terminal");
  if (value !== "default" && !isLimit(value)) throw Error("Choose 1-60 or default");
  const now = value === "default" ? null : Number(value);
  setRule({ rule: "limit", chat, was: ownLimit(desk, chat), now, by: { by: "user" }, set: () => setGroupLimit(desk, chat, now) });
}

export const limitRisk: Record<Locale, string> = {
  zh: "超过 10 条，微信更容易判定是自动发送，账号可能被限制或封禁。",
  en: "Above 10, WeChat is more likely to take it for automatic sending and may restrict or ban the account.",
  ja: "10 件を超えると、WeChat に自動送信と判断されやすくなり、アカウントが制限または停止されるおそれがあります。",
  es: "Con más de 10, es más fácil que WeChat lo tome por envío automático y restrinja o bloquee la cuenta.",
};

/** What a session is sending to this chat right now, or was when it was interrupted. */
const slots = (desk: Desk, chat: string) => Object.entries(desk.get<Record<string, number>>("sending-group:" + chat) ?? {}).filter(([, at]) => at > Date.now() - HOUR);
const recent = (desk: Desk, chat: string) => (desk.get<number[]>("sends:" + chat) ?? []).filter((at) => at > Date.now() - HOUR);

/** Set when all messages of this hour are used up, by on-call and the chat's session together: how many, and when the next can go out. */
export function usedUp(desk: Desk, chat: string): { limit: number; until: number } | undefined {
  const own = desk.db.query("select at from events where chat=? and state='sending' and at>?").all(chat, Date.now() - HOUR) as { at: number }[];
  const limit = groupLimit(desk, chat), all = [...own.map((e) => e.at), ...recent(desk, chat), ...slots(desk, chat).map(([, at]) => at)].sort((a, b) => a - b);
  return all.length < limit ? undefined : { limit, until: all[all.length - limit]! + HOUR };
}

// Hold a slot across the asynchronous send, without holding SQLite open.
// A crash leaves the reservation charged for the hour, with no delivery claim.
export async function withGroupLimit(desk: Desk, chat: string, send: () => Promise<void>) {
  if (desk.app !== "wechat" || !chat.endsWith("@chatroom")) return send();
  const key = "sends:" + chat, pending = "sending-group:" + chat, token = crypto.randomUUID();
  desk.db.transaction(() => {
    const full = usedUp(desk, chat), active = slots(desk, chat);
    if (full) {
      const next = new Date(Math.ceil(full.until / 1000) * 1000);
      const reason = active.length ? " (includes pending or interrupted sends)" : "";
      throw Error("Not sent. Hourly group limit " + full.limit + " reached" + reason + ". Try again at " + next.toString());
    }
    desk.set(pending, { ...Object.fromEntries(active), [token]: Date.now() });
  }).immediate();
  let charge = true;
  try {
    await send();
  } catch (error) {
    charge = !(error instanceof NotSent);
    throw error;
  } finally {
    desk.db.transaction(() => {
      desk.set(pending, Object.fromEntries(slots(desk, chat).filter(([id]) => id !== token)));
      if (charge) desk.set(key, [...recent(desk, chat), Date.now()]);
    }).immediate();
  }
}
