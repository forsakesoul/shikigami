// What a newer version brings. The program that is installed cannot know that, so the website says it (site/latest.ts), and
// also which version is the newest, for whoever cannot reach GitHub. Nothing about the user or this computer is sent.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locale } from "./i18n.ts";
import { cacheDir, type Env } from "./update-state.ts";

const SITE = "https://shikigami.leeguoo.com/latest.json";
/** Tests: a page of their own. Where only the release page is made up, the website is not asked. */
export const SITE_ENV = "SHIKIGAMI_UPGRADE_SITE_URL";
const LOCALES = ["en", "zh", "ja", "es"] as const satisfies readonly Locale[], LONGEST = 200, DAY = 86_400;
export type Lines = Record<Locale, string>;
/** day: when it came out, as 2026-12-31. title: the main thing in it, for the user. news: for an agent, as in news.ts. */
export interface Version { day: string; title?: Lines; news?: Lines }
/** latest is missing while the website cannot tell either. */
export interface Said { latest?: string; versions: Record<string, Version> }

const parts = (v: string) => /^(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
const order = (a: string, b: string): number => { const x = parts(a)!, y = parts(b)!; return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!; };

/** Sessions read this: one short line each, or nothing. */
function lines(x: unknown): Lines | undefined {
  const all = LOCALES.map((l) => { const s = (x as Record<string, unknown> | null)?.[l]; return typeof s === "string" ? s.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim().slice(0, LONGEST) : ""; });
  return all.every(Boolean) ? (Object.fromEntries(LOCALES.map((l, i) => [l, all[i]])) as Lines) : undefined;
}
export function understood(x: unknown): Said {
  const { latest, versions } = (x ?? {}) as { latest?: unknown; versions?: unknown }, out: Said = { versions: {} };
  if (typeof latest === "string" && parts(latest)) out.latest = latest;
  for (const [v, one] of Object.entries((versions ?? {}) as Record<string, { day?: unknown; title?: unknown; news?: unknown }>)) {
    if (!parts(v) || typeof one?.day !== "string" || !/^\d{4}-\d\d-\d\d$/.test(one.day)) continue;
    const title = lines(one.title), news = lines(one.news);
    out.versions[v] = { day: one.day, ...(title ? { title } : {}), ...(news ? { news } : {}) };
  }
  return out;
}

const path = (env: Env) => join(cacheDir(env), "update-news.json");
/** Asks the website and keeps the answer. Never throws; null: no answer. */
export async function ask(env: Env = process.env, timeoutMs = 5000): Promise<Said | null> {
  const url = env[SITE_ENV] || (env.SHIKIGAMI_UPGRADE_LATEST_URL || env.SHIKIGAMI_UPGRADE_LATEST_PAGE_URL ? "" : SITE);
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { "user-agent": "shikigami-upgrade" } });
    if (!res.ok) return null;
    const said = understood(await res.json()), next = path(env) + "." + process.pid + ".tmp";
    mkdirSync(cacheDir(env), { recursive: true });
    writeFileSync(next, JSON.stringify(said) + "\n");
    renameSync(next, path(env));
    return said;
  } catch { return null; }
}
/** What the website said last. */
export function kept(env: Env = process.env): Said { try { return understood(JSON.parse(readFileSync(path(env), "utf8"))); } catch { return { versions: {} }; } }

export interface Brings { /** Since the first newer version came out; 0 when that is not known. */ days: number; /** At most three, for the user. */ titles: Lines[]; /** The main thing in each version, the newest first. */ all: { version: string; day: string; title: Lines }[]; /** Every line for an agent, the newest first. */ news: { version: string; line: Lines }[] }
/** What whoever has `current` gets with `latest`. Of many versions those with something new come before those that repair. */
export function brings(said: Said, current: string, latest: string, now = Date.now() / 1000): Brings {
  if (!parts(current) || !parts(latest)) return { days: 0, titles: [], all: [], news: [] };
  const newer = Object.keys(said.versions).filter((v) => order(v, current) > 0 && order(v, latest) <= 0).sort((a, b) => order(b, a));
  const first = newer.at(-1), out = first ? Date.parse(said.versions[first]!.day + "T00:00:00Z") / 1000 : NaN;
  const ranked = [...newer.filter((v) => v.endsWith(".0")), ...newer.filter((v) => !v.endsWith(".0"))];
  return {
    days: Number.isFinite(out) ? Math.max(0, Math.floor((now - out) / DAY)) : 0,
    titles: ranked.flatMap((v) => said.versions[v]!.title ?? []).slice(0, 3),
    all: newer.flatMap((v) => { const { day, title } = said.versions[v]!; return title ? [{ version: v, day, title }] : []; }),
    news: newer.flatMap((v) => { const line = said.versions[v]!.news; return line ? [{ version: v, line }] : []; }),
  };
}
