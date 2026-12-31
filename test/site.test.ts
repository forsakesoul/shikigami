// The bare address of the website is Chinese. Others are sent to their own language or English, crawlers are not, and a choice stays.
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { guidePage, guidesEn, guidesZh } from "../site/guide.ts";
import { helpEn, helpEs, helpJa, helpKo, helpZh } from "../site/help.ts";
import site, { mac, wanted } from "../site/worker.ts";

const ask = async (path: string, headers: Record<string, string>) => {
  const r = await site.fetch(new Request("https://site.test" + path, { headers, redirect: "manual" }), { ASSETS: { fetch: async () => new Response("page", { headers: { ETag: "x" } }) } });
  return [r.status, r.headers.get("Location"), r.headers.get("Vary") !== null];
};

test("the language a browser asks for", () => {
  const of = (accept: string | null, cookie: string | null = null) => wanted(cookie, accept);
  expect(["zh-CN,zh;q=0.9,en;q=0.8", "zh-TW", "en;q=0.5, zh;q=0.9", "fr,zh;q=0.5"].map((x) => of(x))).toEqual(["zh", "zh", "zh", "zh"]);
  expect(["en-US,en;q=0.9,zh-CN;q=0.8", "fr,en;q=0.9", "fr", "zh;q=0,en"].map((x) => of(x))).toEqual(["en", "en", "en", "en"]);
  expect(["ja,en;q=0.9", "es-MX,es;q=0.9,en;q=0.8", "en;q=0.3,ja-JP", "ko-KR,ko;q=0.9,en-US;q=0.8"].map((x) => of(x))).toEqual(["ja", "es", "ja", "ko"]);
  expect([of(null), of(""), of("*")]).toEqual([undefined, undefined, undefined]);
  expect([of("en-US", "a=1; lang=zh"), of("zh-CN", "lang=en; b=2"), of("en", "lang=ja"), of("en", "lang=xx"), of("en", "slang=zh")]).toEqual(["zh", "en", "ja", "en", "en"]);
});

test("only the bare address moves, and never back from a click", async () => {
  expect(await ask("/", { "Accept-Language": "en-US,en;q=0.9" })).toEqual([302, "/en/", true]);
  expect(await ask("/?utm=x", { "Accept-Language": "ja" })).toEqual([302, "/ja/?utm=x", true]);
  expect(await ask("/", { "Accept-Language": "es-ES" })).toEqual([302, "/es/", true]);
  expect(await ask("/", { "Accept-Language": "ko" })).toEqual([302, "/ko/", true]);
  expect(await ask("/", { "Accept-Language": "zh-CN" })).toEqual([200, null, true]);
  expect(await ask("/", {})).toEqual([200, null, true]); // a crawler
  expect(await ask("/", { "Accept-Language": "en-US", Cookie: "lang=zh" })).toEqual([200, null, true]);
  expect(await ask("/", { "Accept-Language": "zh-CN", Cookie: "lang=en" })).toEqual([302, "/en/", true]);
  expect(await ask("/", { "Accept-Language": "en-US", Referer: "https://site.test/en/" })).toEqual([200, null, true]);
  expect(await ask("/", { "Accept-Language": "en-US", Referer: "https://search.test/" })).toEqual([302, "/en/", true]);
});

test("the button for a Mac leads to the newest app, or to the list", async () => {
  const list = "https://github.com/leeguooooo/shikigami/releases?q=app-v";
  expect(await mac(async () => new Response('cask "shikigami-app" do\n  version "0.35.0"\n'))).toBe("https://github.com/leeguooooo/shikigami/releases/download/app-v0.35.0/shikigami-0.35.0.dmg");
  expect(await mac(async () => new Response('version "0.35.0"', { status: 404 }))).toBe(list);
  expect(await mac(async () => new Response('version "../x"'))).toBe(list);
  expect(await mac(async () => { throw new Error("offline"); })).toBe(list);
});

test("each guide has its own title and description, data that can be read, and leads only to guides that are there", () => {
  const every = [...guidesZh, ...guidesEn];
  for (const of of ["title", "h1", "description"] as const) expect(new Set(every.map((g) => g[of])).size).toBe(every.length);
  for (const [guides, lang, path] of [[guidesZh, "zh-CN", ""], [guidesEn, "en", "en/"]] as const) for (const g of guides) {
    const html = guidePage(g, lang, "式神", "https://site.test/", path, "", ""), data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1]!) as { "@graph": { "@type": string }[] };
    expect(data["@graph"].map((x) => x["@type"])).toEqual(["BreadcrumbList", "FAQPage"]);
    expect(html).toContain(`<link rel="canonical" href="https://site.test/${path}guide/${g.slug}/">`);
    for (const [, to] of html.matchAll(/href="\/(?:en\/)?guide\/([\w-]+)\/"/g)) expect(guides.map((x) => x.slug as string)).toContain(to!);
    for (const end of [".webp", ".phone.webp"]) expect(existsSync(`${import.meta.dir}/../site/assets/${g.picture.name}.${lang.slice(0, 2)}${end}`)).toBe(true);
  }
  expect(guidesEn.map((g) => g.slug)).toEqual(guidesZh.slice(0, 2).map((g) => g.slug));
});

test("the help page says the same in every language", () => {
  const codes = (s: string) => [...s.matchAll(/<code>(.*?)<\/code>/g)].map((m) => m[1]);
  for (const h of [helpZh, helpEn, helpJa, helpEs, helpKo]) {
    expect(h.items).toHaveLength(10);
    expect(h.items.map((x) => codes(x.join()))).toEqual(helpZh.items.map((x) => codes(x.join())));
  }
});
