// What the website says about one visit, and nothing else. The page (site/count.ts) builds it, the server (worker.ts)
// refuses whatever does not pass. The visit itself is not kept, only sums of the day.
export const VISIT = 1;
export const SITE = "https://shikigami.leeguoo.com";
/** The home page, and the guides by their address (site/guide.ts). */
export const PAGES = ["home", "group-questions", "customers-when-away", "wechat-customer-service"] as const, TONGUES = ["zh", "en", "ja", "es", "ko"] as const, DEVICES = ["phone", "computer"] as const;
/** Where somebody came from. "self" is another page of the site, such as after a change of language. */
export const SOURCES = ["direct", "github", "search", "x", "ai", "self", "other"] as const;
/** The parts of the page from top to bottom, by the id they have in site/page.html. "hold" and "dawn" are gone from it: a page
 * that was opened before may still name them, and so do the sums of earlier days. */
export const SCREENS = ["top", "memory", "front", "mail", "less", "cover", "night", "ask", "hold", "session", "daily", "people", "leave", "dawn", "install", "connect", "app", "where", "faq"] as const;
export const CLICKS = ["download-mac", "copy-top", "copy-brew", "copy-sh", "copy-windows", "releases", "github", "docs", "privacy", "language", "cover", "ask", "session", "pictures", "faq"] as const;
/** These count as wanting to install. */
export const INSTALLS: readonly string[] = ["download-mac", "copy-top", "copy-brew", "copy-sh", "copy-windows", "releases"];
/** The installers by their address on the website, and what each fetch adds one to (site/worker.ts). An update goes to GitHub and is not here. */
export const INSTALLERS: Readonly<Record<string, string>> = { "/install.sh": "fetch:sh", "/install.ps1": "fetch:ps1" };
/** Programs that say they only look: search engines, previews of a link, monitors. curl, wget and PowerShell are who installs. */
export const INSTALLER_BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|monitor|uptime|headless|lighthouse/i;
/** Under 10 seconds, under a minute, under five, longer. */
export const TIMES = ["10s", "1m", "5m", "more"] as const;

export interface Visit {
  v: typeof VISIT;
  page: (typeof PAGES)[number];
  language: (typeof TONGUES)[number];
  device: (typeof DEVICES)[number];
  source: (typeof SOURCES)[number];
  /** The lowest one that was reached. */
  screen: (typeof SCREENS)[number];
  /** What was pressed, each once. */
  clicks: (typeof CLICKS)[number][];
  time: (typeof TIMES)[number];
}

const among = (list: readonly string[]) => (x: unknown) => typeof x === "string" && list.includes(x);
const rules: Record<keyof Visit, (x: unknown) => boolean> = {
  v: (x) => x === VISIT, page: among(PAGES), language: among(TONGUES), device: among(DEVICES), source: among(SOURCES), screen: among(SCREENS), time: among(TIMES),
  clicks: (x) => Array.isArray(x) && x.length <= CLICKS.length && new Set(x).size === x.length && x.every(among(CLICKS)),
};
/** The visit when every field is there, allowed, and alone. Else null. */
export function visited(x: unknown): Visit | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const want = Object.keys(rules) as (keyof Visit)[];
  return Object.keys(x).length === want.length && want.every((k) => Object.hasOwn(x, k) && rules[k]((x as Record<string, unknown>)[k])) ? (x as Visit) : null;
}

/** The sums that one visit adds one to. Only three things are kept together with whether somebody wanted to install. A guide adds only its
 * own two, how often it was left and whether somebody wanted to install from there: every other number is about the home page. */
export function visitSums(v: Visit): string[] {
  const three = ["source:" + v.source, "device:" + v.device, "screen:" + v.screen], wants = v.clicks.some((c) => INSTALLS.includes(c));
  if (v.page !== "home") return ["page:" + v.page, ...(wants ? ["install+page:" + v.page] : [])];
  return ["visits", "page:" + v.page, "language:" + v.language, ...three, "time:" + v.time, ...v.clicks.map((c) => "click:" + c), ...(wants ? ["install", ...three.map((x) => "install+" + x)] : [])];
}

/** All sums of some days, for summary(). ?1 and ?2 are the first and the last day, such as 2026-12-31. */
export const TOTALS = "select key, sum(value) as n from site, json_each(site.n) where day between ?1 and ?2 group by key";
export const DAILY = `select day, coalesce(json_extract(n, '$.visits'), 0) as visits, coalesce(json_extract(n, '$.install'), 0) as installs, coalesce(json_extract(n, '$."fetch:sh"'), 0) as sh, coalesce(json_extract(n, '$."fetch:ps1"'), 0) as ps1 from site where day between ?1 and ?2 order by day`;

type Part = { name: string; visits: number; installs: number; rate: number };
/** What the owner wants to know, from the rows of TOTALS. */
export function summary(rows: readonly { key: string; n: number }[]) {
  const sums = new Map(rows.map((r) => [r.key, r.n])), of = (key: string) => sums.get(key) ?? 0, visits = of("visits");
  const rate = (a: number, b: number) => (b === 0 ? 0 : a / b);
  const parts = (kind: string, list: readonly string[]): Part[] => list.map((name) => ({ name, visits: of(kind + ":" + name), installs: of("install+" + kind + ":" + name), rate: rate(of("install+" + kind + ":" + name), of(kind + ":" + name)) }));
  const screens = parts("screen", SCREENS), at = SCREENS.indexOf("install");
  return {
    visits,
    /** How often each installer was fetched, by whatever way somebody got the command. */
    fetched: { sh: of("fetch:sh"), ps1: of("fetch:ps1") },
    /** How many got at least this far. */
    reached: screens.map((s, i) => { const n = screens.slice(i).reduce((a, x) => a + x.visits, 0); return { name: s.name, visits: n, share: rate(n, visits) }; }),
    clicks: CLICKS.map((name) => ({ name, visits: of("click:" + name) })).filter((c) => c.visits > 0).sort((a, b) => b.visits - a.visits),
    /** The command also stands on the first screen, so whoever pressed there has seen it as well. */
    funnel: { visits, saw: screens.reduce((a, s, i) => a + (i >= at ? s.visits : s.installs), 0), installs: of("install"), rate: rate(of("install"), visits) },
    /** Which page led to an install. The home page is not kept a second time. */
    pages: parts("page", PAGES).map((p) => (p.name === "home" ? { ...p, installs: of("install"), rate: rate(of("install"), p.visits) } : p)),
    sources: parts("source", SOURCES), devices: parts("device", DEVICES), screens,
    times: TIMES.map((name) => ({ name, visits: of("time:" + name) })), languages: TONGUES.map((name) => ({ name, visits: of("language:" + name) })),
  };
}
