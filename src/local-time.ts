import type { Locale } from "./i18n.ts";

/** Local "YYYY-MM-DD HH:MM[:SS]" (lark-cli's create_time) as milliseconds. */
export function localTime(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (m === null) return null;
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)).getTime();
  return Number.isFinite(t) ? t : null;
}

/** Older than this, a message reaches the session late: after a pause, a restart, or a move from another tool. */
export const OLD_MS = 15 * 60_000;
/** " (12-26 17:05)", to go after the writer's name: a late or repeated message can be told from a new one. */
export function sentAt(t: number | null): string {
  if (t === null) return "";
  const d = new Date(t), two = (n: number) => String(n).padStart(2, "0");
  return " (" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()) + ")";
}
const LATE: Record<Locale, (n: number, unit: "min" | "h" | "d") => string> = {
  en: (n, unit) => "Sent " + n + " " + unit + " ago. It may have been dealt with already: read what came after it before you do anything.",
  zh: (n, unit) => "这是 " + n + " " + { min: "分钟", h: "小时", d: "天" }[unit] + "前发的，可能已经处理过。先看后面的消息再动手。",
  ja: (n, unit) => n + " " + { min: "分", h: "時間", d: "日" }[unit] + "前のメッセージです。対応済みかもしれません。後のやり取りを読んでから動いてください。",
  es: (n, unit) => "Enviado hace " + n + " " + unit + ". Puede que ya esté resuelto: lee lo que vino después antes de hacer nada.",
};
/** A line for the wake when the oldest of these messages is old, else undefined. */
export function lateLine(times: ReadonlyArray<number | null>, now: number, lang: Locale): string | undefined {
  const age = now - Math.min(...times.filter((t): t is number => t !== null));
  if (!Number.isFinite(age) || age < OLD_MS) return undefined;
  const min = Math.round(age / 60_000);
  return min < 90 ? LATE[lang](min, "min") : min < 36 * 60 ? LATE[lang](Math.round(min / 60), "h") : LATE[lang](Math.round(min / 1440), "d");
}

/** Before a quoted text that did not fit: how to see all of it. */
export const cutLine: Record<Locale, (command: string) => string> = {
  zh: (command) => "原文太长，下面只有开头，后面可能还有要紧的。看全文：" + command,
  en: (command) => "Too long to quote: below is only the beginning, and what matters may come after it. All of it: " + command,
  ja: (command) => "長いため、下は冒頭だけです。続きに大事なことがあるかもしれません。全文: " + command,
  es: (command) => "Es demasiado largo: abajo solo está el principio, y lo importante puede venir después. Completo: " + command,
};
/** Room to keep for that line, with its command. */
export const CUT_BYTES = 260;

/** For a message whose first wake may have arrived: the poller was ended while it was on its way. */
export const repeatLine: Record<Locale, string> = {
  zh: "可能重复：式神中途重启过，这条之前也许已经通知过你。处理过就不用再管。",
  en: "This may be a repetition: Shikigami was restarted while this message was on its way. If you have dealt with it, leave it.",
  ja: "重複の可能性があります：配信中に式神が再起動しました。対応済みなら何もしなくて構いません。",
  es: "Puede ser una repetición: Shikigami se reinició mientras este mensaje estaba en camino. Si ya lo atendiste, déjalo.",
};
