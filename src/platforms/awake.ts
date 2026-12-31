// For when nobody is at the Mac: it does not fall asleep by itself while on-call answers somewhere, if the user wants that, and
// after a time in which nothing was read they hear once who wrote to them.
import type { Subprocess } from "bun";
import type { Locale } from "../i18n.ts";
import { tell } from "./lark/notify.ts";
import type { Desk } from "./lark/oncall.ts";
import { waitingView } from "./waiting.ts";

const KEY = "awake", SEEN = "gap-seen", GAP = "gap";
/** Some chat is answered now: a pause of that app ends it. */
export const covering = (main: Desk): boolean => [main, ...main.others].some((d) => { const p = d.plan() as ReturnType<Desk["plan"]> | undefined; return !!p && !d.get("paused") && (p.allSince > 0 || Object.keys(p.targets).length > 0); });

export const keepAwake = (main: Desk, on: boolean): void => main.set(KEY, on);
export const awakeView = (main: Desk): { on: boolean; ask?: true } => { const on = main.get<boolean | null>(KEY); return { on: on === true, ...(typeof on !== "boolean" && covering(main) ? { ask: true as const } : {}) }; };

/** -s holds only while the Mac has power from the wall, and lets the screen turn off. -w ends it with the service, however that ends. */
const hold = (): Subprocess => { const p = Bun.spawn(["/usr/bin/caffeinate", "-s", "-w", String(process.pid)], { stdin: "ignore", stdout: "ignore", stderr: "ignore" }); p.unref(); return p; };
/** To be called with every look of the service. */
export function awakeRound(start: () => Pick<Subprocess, "kill" | "exitCode"> = hold, mac = process.platform === "darwin"): (main: Desk) => void {
  let held: Pick<Subprocess, "kill" | "exitCode"> | undefined;
  return (main) => {
    const want = mac && main.get(KEY) === true && covering(main);
    if (held && held.exitCode !== null) held = undefined;
    if (want && !held) try { held = start(); } catch { /* the next look */ }
    if (!want && held) { held.kill(); held = undefined; }
  };
}

/** A sleeping Mac wakes for moments: what lies this close together is one time. */
const PIECE_MS = 2 * 60_000, NEAR_MS = 5 * 60_000;
/** Shorter ones pass without a word. */
export const GAP_MS = 10 * 60_000;
/** So many looks, of about five seconds each, everything has to be read before it is said: what came meanwhile is known then. Counted and not timed, for a Mac that falls asleep again. */
export const WELL = 24;
/** An app that stays shut does not hold back the rest for ever. */
const LONGEST = 120;
interface Gap { from: number; to: number; apps: string[]; well: number; looks: number }

const clock = (at: number, now: number): string => { const d = new Date(at), hm = d.toTimeString().slice(0, 5); return d.toDateString() === new Date(now).toDateString() ? hm : (d.getMonth() + 1) + "/" + d.getDate() + " " + hm; };
const words: Record<Locale, { title: (from: string, to: string) => string; body: (names: string, more: number) => string; and: string }> = {
  zh: { title: (a, b) => a + " 到 " + b + " 没看到消息", body: (n, m) => "这段时间找过你的：" + n + (m > 0 ? "，还有 " + m + " 个聊天" : "") + "。都在总览的「等你回」里。", and: "、" },
  en: { title: (a, b) => "No messages were read from " + a + " to " + b, body: (n, m) => "Who wrote to you meanwhile: " + n + (m > 0 ? " and " + m + " more" : "") + ". They are on the Overview, among those who wait for you.", and: ", " },
  ja: { title: (a, b) => a + " から " + b + " までメッセージを確認できませんでした", body: (n, m) => "その間に連絡があった相手: " + n + (m > 0 ? "、ほか " + m + " 件" : "") + "。概要の返信待ちに並んでいます。", and: "、" },
  es: { title: (a, b) => "De " + a + " a " + b + " no se leyeron mensajes", body: (n, m) => "Te escribieron entretanto: " + n + (m > 0 ? " y " + m + " más" : "") + ". Están en Resumen, entre quienes esperan tu respuesta.", and: ", " },
};

/** Looks how long nothing could be read, whatever the reason: the Mac slept, was off or had no network, or an app was shut. */
export async function gapRound(main: Desk, now: number, lang: Locale): Promise<void> {
  const desks = [main, ...main.others].filter((d) => d.plan()), key = (d: Desk) => d.app + (d.acct ? ":" + d.acct : "");
  const before = main.get<Record<string, number> | null>(SEEN) ?? {}, seen: Record<string, number> = {};
  let gap = main.get<Gap | null>(GAP) ?? undefined, wrote = false, behind = false;
  for (const d of desks) {
    const k = key(d), read = d.get<number>("lastPoll") ?? 0, was = before[k] ?? 0;
    // Paused, nobody expects that it is read.
    if (d.get("paused") || read === 0) continue;
    if (was > 0 && read - was >= PIECE_MS) {
      const near = gap && was - gap.to < NEAR_MS;
      if (near || read - was >= GAP_MS || gap === undefined) gap = { from: Math.min(was, gap?.from ?? was), to: Math.max(read, gap?.to ?? read), apps: [...new Set([...(gap?.apps ?? []), k])], well: 0, looks: 0 };
      wrote = true;
    }
    seen[k] = read - was >= 60_000 || was > read ? read : was;
    if (now - read >= PIECE_MS) behind = true;
  }
  if (JSON.stringify(seen) !== JSON.stringify(before)) main.set(SEEN, seen);
  if (!gap) return;
  gap = { ...gap, looks: gap.looks + 1, well: behind || wrote ? 0 : gap.well + 1 };
  if (gap.well < WELL && gap.looks < LONGEST) return main.set(GAP, gap);
  main.set(GAP, null);
  if (gap.to - gap.from < GAP_MS) return;
  const { from, to, apps } = gap, came = waitingView(desks.filter((d) => apps.includes(key(d))), now, () => [], new Set()).filter((w) => !w.idle && ((w.at >= from && w.at <= to) || (w.from >= from && w.from <= to)));
  const names = [...new Set(came.map((w) => w.name).filter(Boolean))];
  if (names.length === 0) return; // nobody missed them
  const w = words[lang], title = w.title(clock(from, now), clock(to, now)), body = w.body(names.slice(0, 5).join(w.and), Math.max(0, names.length - 5));
  await tell(main, title + "\n" + body, { tier: "fyi", title, body, open: { page: "home" } }, now);
}
