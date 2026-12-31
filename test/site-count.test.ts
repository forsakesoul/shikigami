// The count of the website: what a page sends when it is left, and what the server makes of it.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { count, counts, source, time, type Page } from "../site/count.ts";
import website from "../site/worker.ts";
import { CLICKS, DAILY, SCREENS, SITE, summary, TOTALS, visited, type Visit } from "../stats/site.ts";
import server, { type Env } from "../stats/worker.ts";

const read = (name: string) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const good: Visit = { v: 1, page: "home", language: "zh", device: "computer", source: "github", screen: "install", clicks: ["copy-brew", "faq"], time: "1m" };
let db: Database, open = true, asked: string[] = [];
const env: Env = { DB: { prepare: (sql) => ({ bind: (...v) => ({ run: async () => db.query(sql).run(...(v as string[])) }) }) }, LIMIT: { limit: async ({ key }) => { asked.push(key); return { success: open }; } } };
beforeEach(() => { db = new Database(":memory:"); db.exec(read("stats/schema.sql")); open = true; asked = []; });
afterEach(() => db.close());
const send = async (x: unknown, headers: Record<string, string> = {}, method = "POST") =>
  (await server.fetch(new Request("https://stats.test/site", { method, ...(method === "GET" ? {} : { body: typeof x === "string" ? x : JSON.stringify(x) }), headers: { origin: SITE, "cf-connecting-ip": "203.0.113.7", "user-agent": "secret-agent", referer: SITE + "/en/", ...headers } }), env)).status;
const kept = () => db.query("select * from site").all() as { day: string; n: string }[];

/** A window with only what the count uses. */
function page(over: { origin?: string; search?: string; referrer?: string; lang?: string; state?: string; width?: number; coarse?: boolean; navigator?: object; blocked?: boolean } = {}) {
  const sent: string[] = [], on: Record<string, ((e: { target: unknown }) => void)[]> = {}, tops: Record<string, number> = { top: 0 };
  const listen = (type: string, f: (e: { target: unknown }) => void) => { (on[type] ??= []).push(f); };
  let now = 0;
  const w = {
    location: { origin: over.origin ?? SITE, search: over.search ?? "" },
    navigator: { userAgent: "Mozilla/5.0 Safari", sendBeacon: (_to: string, what: string) => { if (over.blocked) throw Error("blocked"); sent.push(what); return true; }, ...over.navigator },
    document: { referrer: over.referrer ?? "", visibilityState: over.state ?? "visible", documentElement: { lang: over.lang ?? "zh-CN" }, getElementById: (id: string) => (id in tops ? { id, getBoundingClientRect: () => ({ top: tops[id]! }) } : null), addEventListener: listen },
    performance: { now: () => now }, innerHeight: 1000, innerWidth: over.width ?? 1200, matchMedia: () => ({ matches: over.coarse ?? false }), addEventListener: listen as Page["addEventListener"],
  } satisfies Page;
  const fire = (type: string, target: unknown = null) => { for (const f of on[type] ?? []) f({ target }); };
  return { w, sent, tops, fire, said: () => sent.map((x) => JSON.parse(x) as Visit), wait: (ms: number) => { now += ms; }, go: (state: string) => { w.document.visibilityState = state; fire("visibilitychange"); } };
}
const pressed = (name: string) => ({ closest: (s: string) => (s === "[data-count]" ? { dataset: { count: name } } : null) });
const linked = (href: string) => ({ closest: (s: string) => (s === "a" ? { dataset: {}, href } : null) });

test("a page says once, when it is left, how far somebody got and what they pressed", () => {
  const p = page({ referrer: "https://github.com/somebody/private-name?token=1" });
  count(p.w);
  expect(p.sent).toEqual([]);
  Object.assign(p.tops, { cover: -900, night: 300, ask: 900 });
  p.fire("click", pressed("copy-top")); p.fire("click", pressed("copy-top")); p.fire("click", linked("https://github.com/leeguooooo/shikigami/releases")); p.fire("click", linked("https://example.com/")); p.fire("click", null);
  p.wait(42_000);
  p.go("hidden"); p.fire("pagehide"); p.go("visible"); p.go("hidden");
  expect(p.said()).toEqual([{ v: 1, page: "home", language: "zh", device: "computer", source: "github", screen: "night", clicks: ["copy-top", "releases"], time: "1m" }]);
  expect(visited(p.said()[0])).not.toBeNull();
  expect(p.sent[0]).not.toMatch(/private|token|Safari/);
});

test("scrolling back up does not take away what was seen", async () => {
  const p = page({ coarse: true, width: 390, lang: "en" });
  count(p.w);
  p.tops.people = 100; p.fire("scroll"); await Bun.sleep(300);
  p.tops.people = 5000; p.fire("pagehide");
  expect(p.said()[0]).toMatchObject({ screen: "people", device: "phone", language: "en", source: "direct" });
});

test("a command marked by hand and copied counts, a press on it alone does not", () => {
  const p = page(), at = { closest: (s: string) => (s === "[data-count]" ? { dataset: { count: "copy-sh" } } : s === "code" ? { dataset: {} } : null) };
  count(p.w);
  p.fire("click", at); p.fire("copy", pressed("faq"));
  const q = page(); count(q.w); q.fire("copy", at);
  p.fire("pagehide"); q.fire("pagehide");
  expect([p.said()[0]!.clicks, q.said()[0]!.clicks]).toEqual([[], ["copy-sh"]]);
});

test("nothing is sent for programs, previews, or whoever asked not to be counted", () => {
  for (const over of [{ origin: "http://localhost:4179" }, { origin: "https://preview.example.com" }, { search: "?nocount" }, { navigator: { webdriver: true } }, { navigator: { userAgent: "Mozilla/5.0 HeadlessChrome/140" } }, { navigator: { userAgent: "Googlebot/2.1" } },
    { navigator: { doNotTrack: "1" } }, { navigator: { globalPrivacyControl: true } }, { navigator: { sendBeacon: undefined } }]) {
    const p = page(over);
    expect(counts(p.w)).toBe(false);
    count(p.w); p.fire("pagehide");
    expect(p.sent).toEqual([]);
  }
  const never = page({ state: "hidden" }); // opened in the background and closed again
  count(never.w); never.fire("pagehide");
  expect(never.sent).toEqual([]);
});

test("a blocked or broken browser does not disturb the page", () => {
  const p = page({ blocked: true }); count(p.w);
  expect(() => p.fire("pagehide")).not.toThrow();
  expect(() => count({} as Page)).not.toThrow();
});

test("only the name of the place somebody came from, and a rough time", () => {
  expect(["", SITE + "/en/", "https://github.com/", "https://www.google.co.jp/", "https://t.co/abc", "https://chatgpt.com/", "https://mygithub.com/", "https://chat.example.com/room/7", "nonsense"].map(source)).toEqual(["direct", "self", "github", "search", "x", "ai", "other", "other", "other"]);
  expect([0, 9_999, 10_000, 60_000, 300_000].map(time)).toEqual(["10s", "10s", "1m", "5m", "more"]);
});

test("every part and every button of the page is on the list", () => {
  const html = read("site/page.html") + read("site/build.ts"), ids = [...html.matchAll(/<section id="(\w+)"/g)].map((m) => m[1]!), marks = [...html.matchAll(/data-count="([\w-]+)"/g)].map((m) => m[1]!);
  expect(ids).toEqual(SCREENS.filter((s) => ids.includes(s))); // in this order
  expect(ids.length).toBeGreaterThan(12);
  for (const language of ["zh", "en", "ja", "es", "ko"]) expect(visited({ ...good, language })).not.toBeNull();
  expect(marks.filter((m) => !(CLICKS as readonly string[]).includes(m))).toEqual([]);
});

test("a visit becomes sums, apart from the computers, and is not kept", async () => {
  expect(await send(good)).toBe(204);
  expect(await send({ ...good, device: "phone", screen: "top", clicks: [], source: "direct" })).toBe(204);
  expect(JSON.parse(kept()[0]!.n)).toEqual({
    visits: 2, "page:home": 2, "language:zh": 2, "source:github": 1, "source:direct": 1, "device:computer": 1, "device:phone": 1, "screen:install": 1, "screen:top": 1, "time:1m": 2,
    "click:copy-brew": 1, "click:faq": 1, install: 1, "install+source:github": 1, "install+device:computer": 1, "install+screen:install": 1,
  });
  expect(db.query("select * from days").all()).toEqual([]);
  expect(JSON.stringify(kept())).not.toMatch(/203\.0|secret/);
  expect(asked).toEqual(["site 203.0.113.7", "site 203.0.113.7"]);
});

test("a guide says which page it is, and keeps out of the numbers of the home page", async () => {
  const p = page({ referrer: "https://www.google.com/" });
  count(p.w, "group-questions"); p.fire("click", pressed("download-mac")); p.fire("pagehide");
  expect(p.said()[0]).toMatchObject({ page: "group-questions", source: "search", clicks: ["download-mac"] });
  await send(p.said()[0]); await send({ ...p.said()[0], clicks: [] }); await send(good);
  const today = new Date().toISOString().slice(0, 10), s = summary(db.query(TOTALS).all(today, today) as { key: string; n: number }[]);
  expect(s.pages).toEqual([{ name: "home", visits: 1, installs: 1, rate: 1 }, { name: "group-questions", visits: 2, installs: 1, rate: 0.5 }, ...["customers-when-away", "wechat-customer-service"].map((name) => ({ name, visits: 0, installs: 0, rate: 0 }))]);
  expect([s.visits, s.funnel.installs, s.sources.find((x) => x.name === "search")!.visits]).toEqual([1, 1, 0]);
});

test("the server refuses what is not on the list, from elsewhere, too long or too often", async () => {
  const { time: _, ...less } = good;
  for (const bad of [less, { ...good, id: "x" }, { ...good, v: 2 }, { ...good, page: "/en/" }, { ...good, language: "fr" }, { ...good, source: "https://github.com/x" }, { ...good, screen: "footer" }, { ...good, clicks: ["copy-brew", "copy-brew"] }, { ...good, clicks: ["x"] }, { ...good, clicks: "faq" }, { ...good, time: 42 }, [good], null, "no json", JSON.stringify(good) + " ".repeat(1024)])
    expect(await send(bad)).toBe(400);
  for (const origin of ["", "null", "http://localhost:4179", SITE + ".example.com"]) expect(await send(good, { origin })).toBe(403);
  expect(await send(good, {}, "GET")).toBe(405);
  for (const no of ["dnt", "sec-gpc"]) expect(await send(good, { [no]: "1" })).toBe(204);
  open = false;
  expect(await send(good)).toBe(429);
  expect(kept()).toEqual([]);
});

test("the numbers for the owner: who is left on each part, what is pressed, and how many want to install", async () => {
  await send(good); // saw it and pressed
  await send({ ...good, screen: "top", clicks: ["copy-top"], source: "x", device: "phone" }); // the command on the first screen
  await send({ ...good, screen: "faq", clicks: ["faq"], source: "x" });
  await send({ ...good, screen: "cover", clicks: [], source: "direct" });
  const today = new Date().toISOString().slice(0, 10), s = summary(db.query(TOTALS).all(today, today) as { key: string; n: number }[]);
  expect(s.funnel).toEqual({ visits: 4, saw: 3, installs: 2, rate: 0.5 });
  expect(s.reached.filter((x) => ["top", "cover", "night", "install", "faq"].includes(x.name)).map((x) => x.visits)).toEqual([4, 3, 2, 2, 1]);
  expect(s.clicks[0]).toEqual({ name: "faq", visits: 2 });
  expect(s.sources.find((x) => x.name === "x")).toEqual({ name: "x", visits: 2, installs: 1, rate: 0.5 });
  expect(s.devices).toEqual([{ name: "phone", visits: 1, installs: 1, rate: 1 }, { name: "computer", visits: 3, installs: 1, rate: 1 / 3 }]);
  expect(db.query(DAILY).all(today, today)).toEqual([{ day: today, visits: 4, installs: 2, sh: 0, ps1: 0 }]);
  expect(summary([]).funnel).toEqual({ visits: 0, saw: 0, installs: 0, rate: 0 });
});

const fetchScript = async (path: string, agent = "curl/8.7.1", method = "GET", over: object = env) => {
  const work: Promise<unknown>[] = [];
  const r = await website.fetch(new Request(SITE + path, { method, headers: { "user-agent": agent, "cf-connecting-ip": "203.0.113.7" } }), { ASSETS: { fetch: async () => new Response("page") }, ...over }, { waitUntil: (p) => { work.push(p); } });
  await Promise.all(work);
  return [r.status, r.headers.get("location")];
};
const GITHUB = "https://raw.githubusercontent.com/leeguooooo/shikigami/main";

test("the installers lead to GitHub, and each fetch is one more for the day", async () => {
  expect(await fetchScript("/install.sh")).toEqual([302, GITHUB + "/install.sh"]);
  expect(await fetchScript("/install.sh?x=1", "Wget/1.24")).toEqual([302, GITHUB + "/install.sh"]);
  expect(await fetchScript("/install.ps1", "Mozilla/5.0 (Windows NT; Windows NT 10.0; en-US) WindowsPowerShell/5.1.22621")).toEqual([302, GITHUB + "/install.ps1"]);
  expect(JSON.parse(kept()[0]!.n)).toEqual({ "fetch:sh": 2, "fetch:ps1": 1 });
  expect(JSON.stringify(kept())).not.toMatch(/203\.0|curl|Wget/);
  const today = new Date().toISOString().slice(0, 10);
  expect(db.query(DAILY).all(today, today)).toEqual([{ day: today, visits: 0, installs: 0, sh: 2, ps1: 1 }]); // a day without a visit
  await send(good);
  const s = summary(db.query(TOTALS).all(today, today) as { key: string; n: number }[]);
  expect([s.fetched, s.visits]).toEqual([{ sh: 2, ps1: 1 }, 1]);
});

test("programs that only look are led there too and not counted", async () => {
  for (const agent of ["Googlebot/2.1", "Slackbot-LinkExpanding 1.0", "facebookexternalhit/1.1", "bingbot/2.0"]) expect((await fetchScript("/install.sh", agent))[0]).toBe(302);
  expect((await fetchScript("/install.sh", "curl/8.7.1", "HEAD"))[0]).toBe(302);
  open = false;
  expect((await fetchScript("/install.sh"))[0]).toBe(302);
  expect(kept()).toEqual([]);
});

test("the installers work when the counting does not", async () => {
  const broken = { DB: { prepare: () => { throw Error("down"); } }, LIMIT: { limit: async () => { throw Error("down"); } } };
  for (const over of [{}, broken, { ...broken, LIMIT: env.LIMIT }]) expect(await fetchScript("/install.sh", undefined, undefined, over)).toEqual([302, GITHUB + "/install.sh"]);
  let done = false;
  const slow = { ...env, LIMIT: { limit: () => new Promise<never>(() => {}) } }; // never answers
  void Promise.resolve(website.fetch(new Request(SITE + "/install.sh"), { ASSETS: { fetch: async () => new Response("") }, ...slow })).then(() => { done = true; });
  await Bun.sleep(10);
  expect(done).toBe(true);
});

test("the website runs its script for the installers and names the same addresses as the documents", () => {
  const config = read("site/wrangler.toml");
  for (const path of ["/install.sh", "/install.ps1"]) {
    expect(config).toContain('"' + path + '"');
    for (const name of ["README.md", "README.zh-CN.md", "docs/guide.md", "docs/guide.zh-CN.md", "site/page.html", "site/build.ts"]) for (const from of [SITE, GITHUB]) expect(read(name)).toContain(from + path);
  }
});
