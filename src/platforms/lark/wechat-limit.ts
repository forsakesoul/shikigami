import { NotSent } from "./oncall-api.ts";
import type { Desk } from "./oncall.ts";
import { ownTerminal } from "./own-terminal.ts";

const HOUR = 3_600_000;

export function groupLimit(desk: Desk, chat: string): number {
  return desk.get<number | null>("send-limit:" + chat) ?? 10;
}

export function changeLimit(desk: Desk, chat: string, value: string, session?: (explicit?: string) => string) {
  if (!ownTerminal(session)) throw Error("Only the user can change this limit in their own terminal");
  if (value !== "default" && !/^(?:[1-9]|[1-5][0-9]|60)$/.test(value)) throw Error("Choose 1-60 or default");
  desk.set("send-limit:" + chat, value === "default" ? null : Number(value));
}

// Hold a slot across the asynchronous send, without holding SQLite open.
// A crash leaves the reservation charged for the hour, with no delivery claim.
export async function withGroupLimit(desk: Desk, chat: string, send: () => Promise<void>) {
  if (desk.app !== "wechat" || !chat.endsWith("@chatroom")) return send();
  const key = "sends:" + chat, pending = "sending-group:" + chat, token = crypto.randomUUID();
  const recent = () => (desk.get<number[]>(key) ?? []).filter(at => at > Date.now() - HOUR).sort((a, b) => a - b);
  const slots = () => Object.entries(desk.get<Record<string, number>>(pending) ?? {}).filter(([, at]) => at > Date.now() - HOUR);
  desk.db.transaction(() => {
    const limit = groupLimit(desk, chat), sent = recent(), active = slots();
    const charged = [...sent, ...active.map(([, at]) => at)].sort((a, b) => a - b);
    if (charged.length >= limit) {
      const next = new Date(Math.ceil((charged[charged.length - limit]! + HOUR) / 1000) * 1000);
      const reason = active.length ? " (includes pending or interrupted sends)" : "";
      throw Error("Not sent. Hourly group limit " + limit + " reached" + reason + ". Try again at " + next.toString());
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
      desk.set(pending, Object.fromEntries(slots().filter(([id]) => id !== token)));
      if (charge) desk.set(key, [...recent(), Date.now()]);
    }).immediate();
  }
}
