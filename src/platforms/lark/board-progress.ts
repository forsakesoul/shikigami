// Local reports only. A turn ending, CI passing and a recipient seeing an answer are independent facts.
import type { Locale } from "../../i18n.ts";
import type { Item } from "./board.ts";

const stages = {
  delivery: ["accepted", "unclear", "failed"],
  turn: ["running", "ended"],
  ci: ["pending", "passed", "failed"],
  reply: ["sent", "received", "failed"],
} as const;
type Stage = keyof typeof stages;
type Result = typeof stages[Stage][number];
type Event = { at: number; owner: string; stage: Stage | "owner"; result?: Result };
export type Progress = { message: string; issue?: string; pr?: string; events: Event[] };
export type Report = { message?: string; issue?: string; pr?: string; event?: string };

export function record(old: Item | undefined, change: Report, owner: string, chat: string | undefined, at: number): Progress | undefined {
  const prev = old?.progress;
  if (!prev && change.message === undefined && change.issue === undefined && change.pr === undefined && change.event === undefined) return;
  const message = change.message ?? prev?.message;
  if (!message || !/^om_[a-zA-Z0-9_-]{1,100}$/.test(message) || !chat || !/^oc_[a-zA-Z0-9_-]+$/.test(chat))
    throw Error("Use --message om_… with --chat oc_…");
  if (prev && (prev.message !== message || old?.chat !== chat)) throw Error("The original chat and message cannot change");
  const p: Progress = { ...prev, message, events: [...(prev?.events ?? [])] };
  for (const key of ["issue", "pr"] as const) {
    const ref = change[key];
    if (ref === undefined) continue;
    if (!/^[a-z0-9-]{1,39}\/[a-z0-9_.-]{1,100}#[1-9]\d{0,14}$/i.test(ref)) throw Error("Use owner/repo#number for --" + key);
    if (p[key] && p[key].toLowerCase() !== ref.toLowerCase()) throw Error("Already linked to a different " + key);
    p[key] = ref;
  }
  if (!prev || old?.owner !== owner) p.events.push({ at, owner, stage: "owner" });
  if (change.event !== undefined) {
    const [stage, result, ...extra] = change.event.split(":") as [Stage, Result, ...string[]];
    if (extra.length || !Object.hasOwn(stages, stage) || !(stages[stage] as readonly string[]).includes(result))
      throw Error("Use --event " + Object.entries(stages).map(([k, v]) => k + ":" + v.join("|")).join(", "));
    const last = current(p, stage);
    if (last?.result !== result || last.owner !== owner) p.events.push({ at, owner, stage, result });
  }
  // Keep the origin and latest verdict for every stage even on a long-running item.
  while (p.events.length > 64) {
    const i = p.events.findIndex((e, n, all) => n > 0 && all.findLastIndex((x) => x.stage === e.stage) > n);
    p.events.splice(i, 1);
  }
  return p;
}

// A new session has its own turn and delivery. CI and replies belong to the item.
function current(p: Progress, stage: Stage): Event | undefined {
  const last = p.events.findLast((e) => e.stage === stage || ((stage === "turn" || stage === "delivery") && e.stage === "owner"));
  return last?.stage === stage ? last : undefined;
}
const latest = (p: Progress, stage: Stage) => current(p, stage)?.result;
export function matches(item: Item, query?: string, filter?: string): boolean {
  const p = item.progress;
  if (query && ![item.id, item.owner, p?.message, p?.issue, p?.pr, ...(p?.events.map((e) => e.owner) ?? [])]
    .some((s) => s && s.toLowerCase() === query.toLowerCase())) return false;
  if (!filter) return true;
  if (filter === "approval") return item.waits === "me";
  if (!p) return false;
  const delivery = latest(p, "delivery"), reply = latest(p, "reply");
  if (filter === "delivery") return delivery === "unclear" || delivery === "failed";
  return latest(p, "turn") === "ended" && reply !== "sent" && reply !== "received";
}

// Only these fixed strings cross the app boundary. References and the event log stay local.
const words: Record<Locale, Record<Result | Stage | "reported" | "unknown", string>> = {
  zh: { reported: "上报进度", delivery: "投递", turn: "本轮", ci: "CI", reply: "回复", unknown: "未知", accepted: "已接收", unclear: "待确认", failed: "失败", running: "进行中", ended: "已结束", pending: "等待中", passed: "通过", sent: "已发送", received: "对方已收到" },
  en: { reported: "Reported", delivery: "Delivery", turn: "Turn", ci: "CI", reply: "Reply", unknown: "unknown", accepted: "accepted", unclear: "unclear", failed: "failed", running: "running", ended: "ended", pending: "pending", passed: "passed", sent: "sent", received: "received" },
  ja: { reported: "報告", delivery: "配信", turn: "ターン", ci: "CI", reply: "返信", unknown: "不明", accepted: "受付済み", unclear: "確認待ち", failed: "失敗", running: "進行中", ended: "終了", pending: "待機中", passed: "成功", sent: "送信済み", received: "相手が受信済み" },
  es: { reported: "Informe", delivery: "Entrega", turn: "Turno", ci: "CI", reply: "Respuesta", unknown: "sin datos", accepted: "aceptada", unclear: "sin confirmar", failed: "falló", running: "en curso", ended: "finalizado", pending: "pendiente", passed: "correcta", sent: "enviada", received: "recibida" },
};
export function summary(p: Progress, locale: Locale): string {
  const w = words[locale];
  return [w.reported, ...Object.keys(stages).map((k) => {
    const stage = k as Stage;
    return w[stage] + " " + w[latest(p, stage) ?? "unknown"];
  })].join(" · ");
}
