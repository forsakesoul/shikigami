// Which versions are out, since when, and which of them repair something serious. Who chose to wait gets the newest one that has
// been out for three days. With a release every few hours the newest of all is never that old, so it is looked for among all.
// GitHub does not list a release that was taken back. Nothing is asked but its list. The Mac app does the same for itself (app/steady.go).
import type { Env } from "./update-state.ts";

const LIST = "https://api.github.com/repos/leeguooooo/shikigami/releases", PAGE = 100, PAGES = 5, DAY = 86_400;
/** Tests: a list of their own. Where only the release page is made up, GitHub is not asked. */
export const LIST_ENV = "SHIKIGAMI_UPGRADE_LIST_URL";
/** In the notes of a release that nobody should wait for. Whoever reads them does not see it. */
export const URGENT = /<!--\s*urgent\s*-->/i;
/** So long a version has to be out. */
export const RIPE = 3 * DAY;
/** Homebrew has the newest version only. Whoever waits there is not left behind for longer than this. */
export const BREW_MOST = 7 * DAY;
/** at: when it came out, in seconds. */
export interface Out { version: string; at: number; urgent: boolean }

/** The versions of the command, back to one that is older than three days. Never throws. */
export async function published(env: Env = process.env, now = Date.now() / 1000, timeoutMs = 15_000): Promise<Out[] | { error: string }> {
  const from = env[LIST_ENV] || (env.SHIKIGAMI_UPGRADE_LATEST_URL || env.SHIKIGAMI_UPGRADE_LATEST_PAGE_URL ? "" : LIST);
  if (!from) return { error: "no list of releases" };
  const out: Out[] = [], token = env.GITHUB_TOKEN || env.GH_TOKEN;
  try {
    for (let page = 1; page <= PAGES; page++) {
      const res = await fetch(from + "?per_page=" + PAGE + "&page=" + page, { signal: AbortSignal.timeout(timeoutMs), headers: { "user-agent": "shikigami-upgrade", accept: "application/vnd.github+json", ...(token ? { authorization: "Bearer " + token } : {}) } });
      if (!res.ok) return { error: "HTTP " + res.status };
      const all = await res.json();
      if (!Array.isArray(all)) return { error: "unexpected list of releases" };
      for (const r of all) {
        const version = /^v(\d+\.\d+\.\d+)$/.exec(String(r?.tag_name))?.[1], at = Date.parse(r?.published_at) / 1000;
        if (version && !r.draft && !r.prerelease && at > 0) out.push({ version, at, urgent: URGENT.test(String(r.body ?? "")) });
      }
      if (all.length < PAGE || out.some((x) => now - x.at >= RIPE)) break;
    }
    return out;
  } catch (e) { return { error: (e as Error).name === "TimeoutError" ? "timed out after " + timeoutMs + "ms" : String((e as Error).message ?? e) }; }
}

const order = Bun.semver.order;
const newerThan = (list: readonly Out[], current: string) => list.filter((x) => order(x.version, current) > 0).sort((a, b) => order(b.version, a.version));
/** Does one of the versions after this one repair something serious? */
export const urgentAfter = (list: readonly Out[], current: string): boolean => newerThan(list, current).some((x) => x.urgent);

/** For whoever waits: the version to install now, or null, and when the next one is old enough.
 * behind: since when there has been a newer one, where only the newest can be had. */
export function ripe(list: readonly Out[], current: string, now: number, behind?: number): { to: string | null; next: number } {
  const newer = newerThan(list, current), old = (x: Out) => now - x.at >= RIPE;
  if (behind !== undefined) {
    const top = newer[0];
    if (!top) return { to: null, next: Infinity };
    const next = Math.min(top.at + RIPE, behind + BREW_MOST);
    return { to: newer.some((x) => x.urgent) || now >= next ? top.version : null, next };
  }
  return { to: newer.find((x) => x.urgent || old(x))?.version ?? null, next: Math.min(...newer.filter((x) => !old(x)).map((x) => x.at + RIPE)) };
}
