// bun site/build.ts → site/dist: two plain pages, nothing to run on a server.
import { mkdir, readdir, rm } from "node:fs/promises";
import { zh, en } from "./words.ts";
import { privacyEn, privacyPage, privacyZh } from "./privacy.ts";

const here = import.meta.dir, dist = here + "/dist", BASE = "https://shikigami.leeguoo.com/";
const read = (name: string) => Bun.file(`${here}/${name}`).text();
const [page, css] = await Promise.all(["page.html", "style.css"].map(read));

// The display font holds only the glyphs in use. A new character in a heading needs `sh site/font.sh`.
const heads = (w: typeof zh) => [w.brand, w.h1, w.askH2, w.voiceH, w.peopleH, w.memoryH, w.sessionH, w.coverH, w.nightH, w.wakeH, w.holdH, w.dawnH, w.getH, w.first, w.appH, w.whereH, w.askH, ...w.hold.map((x) => x[0]), ...w.where.map((x) => x[0])].join("");
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");
const glyphs = [...new Set(ascii + heads(zh) + heads(en))].sort().join("");
if (process.argv.includes("--glyphs")) { process.stdout.write(glyphs); process.exit(0); }
if ((await read("assets/display.txt")) !== glyphs) throw new Error("headings changed: run sh site/font.sh <WDXLLubrifontSC-Regular.ttf>");

await rm(dist, { recursive: true, force: true });
await mkdir(dist + "/en", { recursive: true });
await mkdir(dist + "/assets");

// Every file is named after what is in it. While a new version spreads, a new page then never gets an old file,
// and never keeps it for a year.
const named = new Map<string, string>();
const put = async (name: string, data: Uint8Array | string) => {
  const to = name.replace(/(\.\w+)$/, `.${Bun.hash(data).toString(36)}$1`);
  named.set(name, to);
  await Bun.write(`${dist}/${to}`, data);
};
const link = (text: string) => [...named].reduce((t, [from, to]) => t.replaceAll(from, to), text);
for (const f of await readdir(here + "/assets")) {
  if (f.endsWith(".txt")) continue;
  await put("assets/" + f, await Bun.file(`${here}/assets/${f}`).bytes());
}
await Bun.write(dist + "/assets/OFL.txt", Bun.file(here + "/assets/OFL.txt"));
const js = await Bun.build({ entrypoints: [here + "/page.js"], minify: true, target: "browser" });
if (!js.success) throw new AggregateError(js.logs);
await put("page.js", await js.outputs[0]!.text());
await put("style.css", link(css));

const picks = (name: string, list: { who: string }[], on: number) => list.map((p, i) => `<button type="button" data-pick="${name}" data-at="${i}" aria-pressed="${i === on}">${p.who}</button>`).join("");
for (const w of [zh, en]) {
  const lists: Record<string, string> = {
    whiles: w.whiles.map(([a, b, c], i) => `<li><b>${a}</b><span>${b}</span><em${i === w.whiles.length - 1 ? ' class="you"' : ""}>${c}</em></li>`).join(""),
    hold: w.hold.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(""),
    voice: picks("voice", w.voice, 1),
    people: picks("people", w.people, 0),
    kin: ["memory-use", "wechat-use", "mail-use", "chrome-use", "stop-slop-zh"].map((n) => `<a href="https://github.com/leeguooooo/${n}">${n}</a>`).join(""),
    faq: w.faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join(""),
    steps: w.steps.map((s) => `<li>${s}</li>`).join(""),
    where: `<thead><tr>${w.whereHead.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${w.where.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${c}</td></tr>`).join("")}</tbody>`,
    foot: w.foot.map(([a, b]) => `<a href="${b}">${a}</a>`).join(""),
  };
  const values: Record<string, unknown> = {
    ...w, voiceWho: w.voice[1]!.who, voiceSay: w.voice[1]!.say, who: w.people[0]!.who, ask1: w.people[0]!.ask,
    isleWait: w.isle.wait.replace("{n}", String(w.isle.asks.length)), isleMore: w.isle.more.replace("{n}", String(w.isle.asks.length - 1)), isleFrom: w.isle.asks[0]!.from, isleAgo: w.isle.asks[0]!.ago,
    isleAct: w.isle.act, isleText: w.isle.asks[0]!.text, isleNo: w.isle.no, isleYes: w.isle.yes, isleNames: w.isle.asks.map((a) => a.from).join(" · "), say1st: w.people[0]!.say, base: BASE, locale: w === zh ? "zh_CN" : "en_US", ogImage: w === zh ? "og.zh.jpg" : "og.en.jpg",
    ld: JSON.stringify({ "@context": "https://schema.org", "@graph": [{
      "@type": "SoftwareApplication", name: "Shikigami", alternateName: "式神", description: w.description, inLanguage: w.lang,
      url: BASE + w.path, image: BASE + "assets/icon.png", applicationCategory: "BusinessApplication", operatingSystem: "macOS, Linux, Windows",
      license: "https://opensource.org/license/mit", sameAs: "https://github.com/leeguooooo/shikigami", offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
    }, {
      "@type": "FAQPage", inLanguage: w.lang, url: BASE + w.path,
      mainEntity: w.faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
    }] }).replaceAll("<", "\\u003c"),
    json: JSON.stringify({ js: w.js, isle: w.isle, voice: w.voice, people: w.people, copy: w.copy, copied: w.copied, you: w.you, on: w.on }).replaceAll("<", "\\u003c"),
  };
  const html = page.replace(/\{\{(#?)(\w+)\}\}/g, (all, list, key) => {
    const x = list ? lists[key] : values[key];
    if (typeof x !== "string") throw new Error("no words for " + all);
    return x;
  });
  await Bun.write(`${dist}/${w.path}index.html`, link(html));
}
await Bun.write(dist + "/privacy/index.html", privacyPage(privacyZh, zh.lang, "../", "../en/privacy/"));
await Bun.write(dist + "/en/privacy/index.html", privacyPage(privacyEn, en.lang, "../", "../../privacy/"));
const both = [zh, en].map((w) => `<xhtml:link rel="alternate" hreflang="${w.lang}" href="${BASE}${w.path}"/>`).join("");
await Bun.write(dist + "/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${[zh, en].map((w) => `<url><loc>${BASE}${w.path}</loc>${both}</url>`).join("\n")}
<url><loc>${BASE}privacy/</loc></url>
<url><loc>${BASE}en/privacy/</loc></url>
</urlset>
`);
// Shows Bing and others that a notice of a change comes from this site (publish.sh). It is public by design.
const KEY = "048a20ce8beb90ba10d36fca0a5cd469";
await Bun.write(`${dist}/${KEY}.txt`, KEY);
await Bun.write(dist + "/robots.txt", `User-agent: *\nAllow: /\nSitemap: ${BASE}sitemap.xml\n`);
await Bun.write(dist + "/404.html", `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>404 · Shikigami</title><body style="background:#050d2e;color:#fff6e3;font:18px/1.7 system-ui;display:grid;place-content:center;min-height:90vh;text-align:center"><p>这里没有东西。<a style="color:inherit" href="/">回首页</a></p><p lang="en">Nothing here. <a style="color:inherit" href="/en/">Home</a></p></body></html>`);

// For language models: the same words as the page, without the page.
const plain = (s: string) => s.replaceAll("<br>", " ").replace(/<a href="([^"]*)">(.*?)<\/a>/g, "[$2]($1)").replace(/<[^>]+>/g, "");
const about = (w: typeof zh, h: string[]) => `${w.description}

## ${h[0]}

${w.faq.map(([q, a]) => `### ${q}\n\n${a}`).join("\n\n")}

## ${h[1]}

${w.where.map(([a, b, c]) => `- ${a}: ${b} (${w.whereHead[2]} ${c})`).join("\n")}

## ${h[2]}

- macOS / Linux: \`curl -fsSL https://raw.githubusercontent.com/leeguooooo/shikigami/main/install.sh | sh\`
- Windows x64: \`irm https://raw.githubusercontent.com/leeguooooo/shikigami/main/install.ps1 | iex\`
${w.steps.map((s) => "- " + plain(s)).join("\n")}

## ${h[3]}

${[[w.docs, w.docsUrl], ...w.foot].map(([a, b]) => `- [${a}](${b})`).join("\n")}`;
await Bun.write(dist + "/llms.txt", `# Shikigami (式神)

> ${about(en, ["Questions", "Platforms", "Install", "Links"])}

# 中文

${about(zh, ["常见问题", "平台", "安装", "链接"])}
`);

await Bun.write(dist + "/_headers", `${[...named.values()].map((f) => `/${f}\n  Cache-Control: public, max-age=31536000, immutable`).join("\n")}
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
`);
console.log("site/dist", named.get("style.css"), named.get("page.js"));
