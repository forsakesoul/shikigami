import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { isChinese, type Around } from "./chinese.ts";
import { englishHits, isEnglish } from "./english.ts";
import { detectLang } from "./i18n.ts";
export function checkProfile(env: NodeJS.ProcessEnv): void {
  const path = join(env.HOME || homedir(), ".config", "stop-slop-zh", "chat-style.md");
  try {
    if (!readFileSync(path, "utf8").trim()) throw new Error("empty");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("Cannot read chat-style.md");
  }
}

/** The program that checks Chinese text. On Windows the installer puts it next to ours. "" when it is switched off. */
export function stopSlop(env: NodeJS.ProcessEnv): string {
  if (env.OCS_STOP_SLOP !== undefined) return env.OCS_STOP_SLOP === "off" ? "" : env.OCS_STOP_SLOP;
  const ours = join(dirname(process.execPath), "stop-slop.exe");
  return process.platform === "win32" && existsSync(ours) ? ours : "stop-slop";
}

/** An address and what follows it up to the next space or Chinese character. */
export const LINK = /\bhttps?:\/\/[^\s\p{Script=Han}，。；！？、）】」]+/giu;

/** Does the check for Chinese go for this text? `history`: the user's own latest messages, oldest first. `around`: what the others wrote, newest first. */
export const needsCheck = (text: string, env: NodeJS.ProcessEnv, history: readonly string[] = [], around: Around = {}): boolean =>
  isChinese(text, { near: [...(around.near ?? []), ...history.toReversed()], locale: around.locale ?? (() => detectLang(env)) });

/** What gives an English text away. null: it is not English, or the check of the style is switched off. */
const englishCheck = (text: string, env: NodeJS.ProcessEnv): string[] | null => {
  if (stopSlop(env) === "") return null;
  const hits = englishHits(text);
  return hits.length > 0 || isEnglish(text) ? hits : null;
};

/** "TA" for somebody, or both words at once: people who know each other write a name. Not where it is part of an address, a code or a quote. */
const NEITHER = /(?<![A-Za-z0-9_./-])(?:TA|Ta)(?![A-Za-z0-9_./-])|[他她]\s*[/／]\s*[她他]|他（她）|她（他）|他\(她\)|她\(他\)/;
const neither = (text: string): string[] => {
  const hit = NEITHER.exec(text.replace(LINK, " ").replace(/```[\s\S]*?```|`[^`\n]*`|^>.*$|「[^」\n]*」|“[^”\n]*”|"[^"\n]*"/gm, " "));
  return hit ? ["· ZH1 「" + hit[0] + "」：写名字或平时的叫法，或者省掉主语，不要猜是他还是她"] : [];
};

type Item = { id: string; level: string; name: string; flagged: boolean; count?: number; advice: string; hits?: { line: number; excerpt: string; whole?: boolean }[] };
export function slopHits(text: string, env: NodeJS.ProcessEnv, history: string[] = [],
  review?: { question?: string; notes: string[]; adviceOnly?: boolean }, around?: Around): string[] | null {
  if (!needsCheck(text, env, history, around)) {
    const hits = englishCheck(text, env);
    if (hits === null || !review?.adviceOnly) return hits;
    review.notes.push(...hits);
    return [];
  }
  const bin = stopSlop(env);
  if (!bin) return null;
  const dir = mkdtempSync(join(tmpdir(), "party-draft-"));
  try {
    const draft = join(dir, "message.txt");
    writeFileSync(draft, text, { mode: 0o600 });
    const prior = history.slice(-10).map(h => h.replace(LINK, "").trim()).filter(Boolean);
    const detect = (context: boolean) => execFileSync(bin,
      ["detect", draft, "--chat", context ? "--context" : "--history", "-", "--json"], {
        input: JSON.stringify(context ? {question: review?.question, own: prior} : prior),
        encoding: "utf8", stdio: ["pipe", "pipe", "ignore"], timeout: 10000,
        env: { PATH: env.PATH ?? process.env.PATH },
      });
    let raw: string;
    if (review?.question) {
      try { raw = detect(true); }
      catch (err) {
        // Older detectors understand only --history. Don't repeat a timeout or a missing binary.
        if (typeof (err as {status?: number}).status !== "number") throw err;
        raw = detect(false);
      }
    } else raw = detect(false);
    const report = JSON.parse(raw) as { meta: {mode: string}; items: Item[] };
    if (report.meta?.mode !== "chat" || !Array.isArray(report.items) ||
        !report.items.some(item => item.id === "IM3" && typeof item.flagged === "boolean")) return null;
    const who = neither(text);
    if (review) {
      if (review.adviceOnly) review.notes.push(...who);
      // Don't quote private drafts in diagnostics. New context-only signals are advisory.
      for (const i of report.items) {
        if ((i.level === "H" && /^IM\d+$/.test(i.id) && (i.count ?? 0) > 0)
            || (i.flagged && (review.adviceOnly || /^IM(?:7|2[0-3])$/.test(i.id)))) {
          review.notes.push(i.id + " " + i.advice);
        }
      }
    }
    return [...who, ...report.items.filter(i => (i.level === "A" || i.level === "B") && i.flagged && !(review && /^IM(?:7|2[0-3])$/.test(i.id)))
      .map(i => ["· " + i.id + " " + i.name + "：" + i.advice,
        // Which sentence, so one rewrite is enough (#35).
        ...(i.hits ?? []).slice(0, 3).map(h => (h.whole === true ? "  整条：" : "  第 " + h.line + " 行：") + h.excerpt)].join("\n"))];
  } catch { return null; }
  finally { rmSync(dir, { recursive: true, force: true }); }
}

export function passesChatCheck(text: string, history: string[], env = process.env, around?: Around): boolean {
  if (!needsCheck(text, env, history, around)) return (englishCheck(text, env) ?? []).length === 0;
  try {
    checkProfile(env);
    return slopHits(text, env, history, undefined, around)?.length === 0;
  } catch {
    return false;
  }
}
