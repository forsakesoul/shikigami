// bun site/build.ts → site/dist: two plain pages, nothing to run on a server.
import { cp, mkdir, rm } from "node:fs/promises";
import { zh, en } from "./words.ts";

const here = import.meta.dir, dist = here + "/dist", BASE = "https://shikigami.leeguoo.com/";
const read = (name: string) => Bun.file(`${here}/${name}`).text();
const [page, css, scene, script] = await Promise.all(["page.html", "style.css", "scene.js", "page.js"].map(read));
const v = Bun.hash(css + scene + script).toString(36);

// The display font holds only the glyphs in use. A new character in a heading needs `sh site/font.sh`.
const heads = (w: typeof zh) => [w.brand, w.h1, w.voiceH, w.peopleH, w.memoryH, w.sessionH, w.coverH, w.nightH, w.wakeH, w.holdH, w.dawnH, w.getH, w.first, w.appH, w.whereH, ...w.hold.map((x) => x[0]), ...w.where.map((x) => x[0])].join("");
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");
const glyphs = [...new Set(ascii + heads(zh) + heads(en))].sort().join("");
if (process.argv.includes("--glyphs")) { process.stdout.write(glyphs); process.exit(0); }
if ((await read("assets/display.txt")) !== glyphs) throw new Error("headings changed: run sh site/font.sh <WDXLLubrifontSC-Regular.ttf>");

await rm(dist, { recursive: true, force: true });
await mkdir(dist + "/en", { recursive: true });
await cp(here + "/assets", dist + "/assets", { recursive: true });
await rm(dist + "/assets/display.txt");
const js = await Bun.build({ entrypoints: [here + "/page.js"], minify: true, target: "browser" });
if (!js.success) throw new AggregateError(js.logs);
await Bun.write(dist + "/page.js", js.outputs[0]!);
await Bun.write(dist + "/style.css", css);

const picks = (name: string, list: { who: string }[], on: number) => list.map((p, i) => `<button type="button" data-pick="${name}" data-at="${i}" aria-pressed="${i === on}">${p.who}</button>`).join("");
for (const w of [zh, en]) {
  const lists: Record<string, string> = {
    hold: w.hold.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(""),
    voice: picks("voice", w.voice, 1),
    people: picks("people", w.people, 0),
    kin: ["memory-use", "wechat-use", "mail-use", "chrome-use", "stop-slop-zh"].map((n) => `<a href="https://github.com/leeguooooo/${n}">${n}</a>`).join(""),
    steps: w.steps.map((s) => `<li>${s}</li>`).join(""),
    where: `<thead><tr>${w.whereHead.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${w.where.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${c}</td></tr>`).join("")}</tbody>`,
    foot: w.foot.map(([a, b]) => `<a href="${b}">${a}</a>`).join(""),
  };
  const values: Record<string, unknown> = {
    ...w, v, voiceWho: w.voice[1]!.who, voiceSay: w.voice[1]!.say, who: w.people[0]!.who, ask1: w.people[0]!.ask, say1st: w.people[0]!.say, base: BASE, ogImage: w === zh ? "og.zh.jpg" : "og.en.jpg",
    ld: JSON.stringify({
      "@context": "https://schema.org", "@type": "SoftwareApplication", name: "Shikigami", alternateName: "式神", description: w.description, inLanguage: w.lang,
      url: BASE + w.path, image: BASE + "assets/icon.png", applicationCategory: "BusinessApplication", operatingSystem: "macOS, Linux, Windows",
      license: "https://opensource.org/license/mit", sameAs: "https://github.com/leeguooooo/shikigami", offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
    }).replaceAll("<", "\\u003c"),
    json: JSON.stringify({ js: w.js, voice: w.voice, people: w.people, copy: w.copy, copied: w.copied, you: w.you, on: w.on }).replaceAll("<", "\\u003c"),
  };
  const html = page.replace(/\{\{(#?)(\w+)\}\}/g, (all, list, key) => {
    const x = list ? lists[key] : values[key];
    if (typeof x !== "string") throw new Error("no words for " + all);
    return x;
  });
  await Bun.write(`${dist}/${w.path}index.html`, html);
}
const both = [zh, en].map((w) => `<xhtml:link rel="alternate" hreflang="${w.lang}" href="${BASE}${w.path}"/>`).join("");
await Bun.write(dist + "/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${[zh, en].map((w) => `<url><loc>${BASE}${w.path}</loc>${both}</url>`).join("\n")}
</urlset>
`);
await Bun.write(dist + "/robots.txt", `User-agent: *\nAllow: /\nSitemap: ${BASE}sitemap.xml\n`);
// Script and styles are asked for by the hash of what is in them.
await Bun.write(dist + "/_headers", `/page.js
  Cache-Control: public, max-age=31536000, immutable
/style.css
  Cache-Control: public, max-age=31536000, immutable
/assets/*
  Cache-Control: public, max-age=86400
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`);
console.log("site/dist", v);
