// A code that is good for a few minutes, such as one to pair a phone: it is made once the user says that they are there.
// It lies in a file of its own that only they can read, never in the list, a log or a backup, and goes when its time is over.
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dm } from "../../deliver.ts";
import { localeOf, promptLocale, type Locale } from "../../i18n.ts";
import { selfTyped } from "../../idle.ts";
import { reaches } from "../../sessions/put-state.ts";
import { home, type Desk } from "./oncall.ts";
import { openAsks, save, type Ask } from "./oncall-ask.ts";

export const CODE_MAX = 60, CODE_LONG = 2_000;
/** So long a session has to make one. After that the user can press again. */
const MAKING_MS = 5 * 60_000, AGAIN_MS = 30_000;
const NAME = /^[0-9a-f]{4,32}$/;
const at_ = (id: string) => join(home(), "codes", id);
export interface Code { text: string; qr: boolean; till: number }

export const codeChoice: Record<Locale, [string, string]> = { zh: ["我在，现在生成", "先不用"], en: ["I am here, make it now", "Not now"], ja: ["今いるので作って", "今はいい"], es: ["Estoy aquí, créalo ya", "Ahora no"] };

export function dropCode(id: string): void { if (NAME.test(id)) rmSync(at_(id), { force: true }); }
export function readCode(id: string, now = Date.now()): Code | undefined {
  if (!NAME.test(id) || !existsSync(at_(id))) return undefined;
  try {
    const c = JSON.parse(readFileSync(at_(id), "utf8")) as Code;
    if (c.till > now) return c;
  } catch { /* half written, or not ours */ }
  dropCode(id);
  return undefined;
}
export function writeCode(id: string, c: Code): void {
  if (!NAME.test(id)) throw Error("No such request");
  mkdirSync(join(home(), "codes"), { recursive: true, mode: 0o700 });
  chmodSync(join(home(), "codes"), 0o700);
  const part = at_(id) + ".part";
  writeFileSync(part, JSON.stringify(c), { mode: 0o600 });
  renameSync(part, at_(id));
}

/** What the app shows of it. */
export function codeView(a: Ask, now = Date.now()): { making?: true; codeText?: string; codeQR?: true; codeTill?: string } {
  if (!a.wait?.code) return {};
  const c = readCode(a.id, now);
  if (c) return { codeText: c.text, ...(c.qr ? { codeQR: true as const } : {}), codeTill: new Date(c.till).toISOString() };
  return a.wait.wanted !== undefined && !a.wait.made && now - a.wait.wanted < MAKING_MS ? { making: true } : {};
}

/** The user is there: the session makes one now. What is over is removed. */
export async function codes(desk: Desk, at = Date.now()): Promise<void> {
  const open = openAsks(desk).filter((a) => a.wait?.code);
  const dir = join(home(), "codes");
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (!open.some((a) => a.id === f)) rmSync(join(dir, f), { force: true }); else readCode(f, at);
  for (const a of open) {
    const w = a.wait!;
    if (w.wanted === undefined || w.heard || at - w.wanted >= MAKING_MS || at - (w.tried ?? 0) < AGAIN_MS) continue;
    const zh = promptLocale(localeOf(desk.get("locale"))) === "zh", make = selfTyped() + " oncall wait code " + w.item;
    const out = await dm(desk.exec, a.owner, zh
      ? "式神：用户现在在，可以生成了（" + w.item + "）：" + a.text + "。马上生成，然后显示给用户：" + make + " --minutes <还有几分钟有效> -，码从标准输入给，不要写在命令里、消息里或文件里。是要扫的就加 --qr。你记的下一步：" + w.next + "。办成了就 " + selfTyped() + " oncall wait done " + w.item + "，码会一起收起。"
      : "Shikigami: the user is there now, so make it (" + w.item + "): " + a.text + ". Do it at once and show it to them: " + make + " --minutes <how long it is good for> -, with the code on standard input, not in the command, a message or a file. Add --qr if it is to be scanned. Your next step: " + w.next + ". When it worked: " + selfTyped() + " oncall wait done " + w.item + ", which takes the code away too.").catch(() => null);
    const ok = reaches(out, a.owner);
    desk.db.transaction(() => { const now = desk.get<Ask | null>("ask:" + a.id); if (now?.state === "open" && now.wait?.wanted === w.wanted) save(desk, { ...now, wait: { ...now.wait!, tried: at, ...(ok ? { heard: true } : {}) } }); }).immediate();
  }
}
