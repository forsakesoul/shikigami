// What a computer may say about itself in the anonymous count, and nothing else. The program builds its report with this
// file and the server (worker.ts) refuses whatever does not pass it. One field more needs a new explanation for the
// user first: raise ASKED, see src/stats.ts. `v` says which explanation a report goes by, and has exactly the fields of that
// one. The server takes the earlier ones too: from an old version, and from whoever has not seen the new explanation yet.
export const VERSION = 2;
export const SYSTEMS = ["darwin", "linux", "windows"] as const, CHIPS = ["arm64", "x64"] as const, LANGUAGES = ["en", "zh", "ja", "es"] as const;
export const CHATS = ["lark", "wechat", "dingtalk", "wecom", "slack", "telegram", "whatsapp", "douyin"] as const;

/** How far the setup got: installed, a chat app connected, on-call told to answer somewhere. */
export const STEPS = ["installed", "connected", "oncall"] as const;
/** login: a chat app wants the user to sign in. read, send: it could not. ai: the AI did not work. update: a new version could not be installed. */
export const FAULTS = ["login", "read", "send", "ai", "update"] as const;
/** none: neither of the two. */
export const AIS = ["claude", "codex", "both", "none"] as const;

export interface Report {
  v: number;
  shikigami: string;
  /** Version of the Mac app, "" without one. */
  app: string;
  system: (typeof SYSTEMS)[number];
  chip: (typeof CHIPS)[number];
  language: (typeof LANGUAGES)[number];
  /** The kinds of chat app that are connected, not whose. */
  chats: (typeof CHATS)[number][];
  oncall: boolean;
  first_this_week: boolean;
  first_this_month: boolean;
  /** The week it was installed in, such as 2027-W01, or "before". */
  installed: string;
  /** The furthest it ever got. */
  step?: (typeof STEPS)[number];
  /** In the 24 hours before the report, as are the two after it. */
  sent?: boolean;
  drafted?: boolean;
  /** The kinds only, never what an error said. */
  faults?: (typeof FAULTS)[number][];
  ai?: (typeof AIS)[number];
}
/** The explanation that named each field first. */
export const SINCE: Record<keyof Report, number> = {
  v: 1, shikigami: 1, app: 1, system: 1, chip: 1, language: 1, chats: 1, oncall: 1, first_this_week: 1, first_this_month: 1, installed: 1,
  step: 2, sent: 2, drafted: 2, faults: 2, ai: 2,
};

/** The ISO week of a day in UTC. */
export function week(at: number): string {
  const d = new Date(at); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // its Thursday
  return d.getUTCFullYear() + "-W" + String(Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7)).padStart(2, "0");
}
/** The week of the first release. Nothing was installed before it. */
export const FIRST_WEEK = "2026-W52";

const version = (x: unknown) => typeof x === "string" && /^(0|[1-9]\d?)\.(0|[1-9]\d{0,2})\.(0|[1-9]\d?)$/.test(x);
const among = (list: readonly string[]) => (x: unknown) => typeof x === "string" && list.includes(x);
const yes = (x: unknown) => typeof x === "boolean";
const some = (list: readonly string[]) => (x: unknown) => Array.isArray(x) && x.length <= list.length && new Set(x).size === x.length && x.every(among(list));
const rules: Record<keyof Report, (x: unknown, now: number) => boolean> = {
  v: (x) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= VERSION, shikigami: version, app: (x) => x === "" || version(x),
  system: among(SYSTEMS), chip: among(CHIPS), language: among(LANGUAGES),
  chats: some(CHATS), oncall: yes, first_this_week: yes, first_this_month: yes, step: among(STEPS), sent: yes, drafted: yes, faults: some(FAULTS), ai: among(AIS),
  installed: (x, now) => x === "before" || (typeof x === "string" && /^20\d\d-W(0[1-9]|[1-4]\d|5[0-3])$/.test(x) && x >= FIRST_WEEK && x <= week(now + 86_400_000)),
};

/** The report when every field of its explanation is there, allowed, and alone. Else null. */
export function checked(x: unknown, now = Date.now()): Report | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const v = (x as { v?: unknown }).v, has = Object.keys(x), want = (Object.keys(rules) as (keyof Report)[]).filter((k) => SINCE[k] <= Number(v));
  return rules.v(v, now) && has.length === want.length && want.every((k) => Object.hasOwn(x, k) && rules[k]((x as Record<string, unknown>)[k], now)) ? (x as Report) : null;
}
