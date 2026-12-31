// One anonymous line about a visit, sent when the page is left: which parts were seen, what was pressed, no more (stats/site.ts).
// Nothing is stored in the browser and nothing in it tells one visitor from another.
import { SCREENS, SITE, VISIT, type Visit } from "../stats/site.ts";

const TO = "https://shikigami-stats.leeguoo.com/site";
const HOSTS: [Visit["source"], RegExp][] = [
  ["github", /(^|\.)github\.(com|io)$/],
  ["x", /(^|\.)(x\.com|twitter\.com|t\.co)$/],
  ["ai", /(^|\.)(chatgpt\.com|claude\.ai|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|kimi\.com|doubao\.com|deepseek\.com)$/],
  ["search", /(^|\.)(google\.[a-z.]{2,6}|bing\.com|duckduckgo\.com|baidu\.com|sogou\.com|so\.com|yahoo\.(com|co\.jp)|ecosia\.org|yandex\.(com|ru)|search\.brave\.com)$/],
];
/** The address somebody came from stays here. Only its name on the list is sent. */
export function source(referrer: string): Visit["source"] {
  if (referrer === "") return "direct";
  let at: URL;
  try { at = new URL(referrer); } catch { return "other"; }
  return at.origin === SITE ? "self" : HOSTS.find(([, is]) => is.test(at.hostname))?.[0] ?? "other";
}
export const time = (ms: number): Visit["time"] => (ms < 10_000 ? "10s" : ms < 60_000 ? "1m" : ms < 300_000 ? "5m" : "more");

/** What a link leads to, where the element does not say it itself. */
function link(href: string): string | undefined {
  if (href.endsWith("/privacy/")) return "privacy";
  if (!/^https:\/\/github\.com\/leeguooooo\/shikigami/.test(href)) return undefined;
  return href.endsWith("/releases") ? "releases" : href.includes("/blob/") || href.includes("#") ? "docs" : "github";
}

interface Spot { closest(selector: string): (Spot & { dataset: Record<string, string | undefined>; href?: string }) | null }
interface Part { id: string; getBoundingClientRect(): { top: number } }
/** As much of a window as this needs. */
export interface Page {
  location: { origin: string; search: string };
  navigator: { webdriver?: boolean; userAgent: string; doNotTrack?: string | null; globalPrivacyControl?: boolean; sendBeacon?(to: string, what: string): boolean };
  document: { referrer: string; visibilityState: string; documentElement: { lang: string }; getElementById(id: string): Part | null; addEventListener(type: string, on: (e: { target: unknown }) => void, how?: object): void };
  performance: { now(): number };
  innerHeight: number; innerWidth: number;
  matchMedia(query: string): { matches: boolean };
  addEventListener(type: string, on: () => void, how?: object): void;
}

/** Only on the real address, by a person, who has not asked to be left out. "?nocount" is for looking at it ourselves. */
export function counts({ location, navigator: n }: Page): boolean {
  return location.origin === SITE && !new URLSearchParams(location.search).has("nocount") && n.webdriver !== true && !/bot|crawl|spider|headless|lighthouse|preview/i.test(n.userAgent)
    && n.doNotTrack !== "1" && n.globalPrivacyControl !== true && typeof n.sendBeacon === "function";
}

export function count(w: Page, name: Visit["page"] = "home"): void {
  try {
    if (!counts(w)) return;
    const { document: d } = w, clicks = new Set<string>();
    let lowest = 0, sent = false, looking = false, seen = d.visibilityState === "visible", from = w.performance.now();
    const look = () => {
      looking = false;
      for (let i = SCREENS.length - 1; i > lowest; i--) if ((d.getElementById(SCREENS[i]!)?.getBoundingClientRect().top ?? Infinity) <= w.innerHeight * 0.55) lowest = i;
    };
    // At most four times a second, and not while the page is being drawn.
    w.addEventListener("scroll", () => { if (!looking && !sent) { looking = true; setTimeout(look, 250); } }, { passive: true });
    const press = (e: { target: unknown }, only = "") => {
      const at = e.target as Partial<Spot> | null, near = (s: string) => at?.closest?.(s) ?? null;
      const marked = near("[data-count]"), name = marked?.dataset.count ?? (only ? undefined : link(near("a")?.href ?? ""));
      if (name && name.startsWith(only)) clicks.add(name);
    };
    d.addEventListener("click", (e) => { if (!(e.target as Partial<Spot> | null)?.closest?.("code")) press(e); }, { capture: true });
    // Marked by hand and copied with the keyboard is copied as well.
    d.addEventListener("copy", (e) => press(e, "copy-"));
    const leave = () => {
      if (sent || !seen) return;
      sent = true;
      look();
      const visit = {
        v: VISIT, page: name, language: d.documentElement.lang.slice(0, 2), device: w.matchMedia("(pointer: coarse)").matches && w.innerWidth <= 820 ? "phone" : "computer",
        source: source(d.referrer), screen: SCREENS[lowest]!, clicks: [...clicks], time: time(w.performance.now() - from),
      };
      try { w.navigator.sendBeacon!(TO, JSON.stringify(visit)); } catch { /* blocked: then it is not counted */ }
    };
    // On a phone, going to the background is often the last thing a page hears.
    d.addEventListener("visibilitychange", () => { if (d.visibilityState === "hidden") leave(); else if (!seen) { seen = true; from = w.performance.now(); } });
    w.addEventListener("pagehide", leave);
  } catch { /* never in the way of the page */ }
}
