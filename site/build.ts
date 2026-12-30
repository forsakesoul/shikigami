// bun site/build.ts → site/dist: two plain pages, nothing to run on a server.
import { mkdir, readdir, rm } from "node:fs/promises";
import { zh, en } from "./words.ts";
import { privacyEn, privacyEs, privacyJa, privacyPage, privacyZh } from "./privacy.ts";

const here = import.meta.dir, dist = here + "/dist", BASE = "https://shikigami.leeguoo.com/";
const read = (name: string) => Bun.file(`${here}/${name}`).text();
const [page, css] = await Promise.all(["page.html", "style.css"].map(read));

// The display font holds only the glyphs in use. A new character in a heading needs `sh site/font.sh`.
const heads = (w: typeof zh) => [w.brand, w.h1, w.askH2, w.dailyH, w.peopleH, w.leaveH, w.sessionH, w.coverH, w.nightH, w.holdH, w.dawnH, w.getH, w.first, w.appH, w.whereH, w.askH, ...w.hold.map((x) => x[0]), ...w.where.map((x) => x[0]), ...w.device.map((x) => x[0]), ...w.people.map((x) => x[0])].join("");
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

/** The link to the other language is remembered: worker.ts and the page for wrong addresses look at it. */
const pick = (lang: string) => `document.cookie='lang=${lang};path=/;max-age=31536000;samesite=lax'`;
const tabs = (names: string[]) => names.map((n, i) => `<button type="button" data-tab="${i}" aria-pressed="${i === 0}">${n}</button>`).join("");
const rows = (list: string[][]) => list.map(([a, b, c], i) => `<li><b>${a}</b><span>${b}</span><em${i === list.length - 1 ? ' class="you"' : ""}>${c}</em></li>`).join("");
const table = (head: string[], list: string[][]) => `<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${list.map(([a, b, c]) => `<tr><th scope="row">${a}</th><td>${b}</td><td>${c}</td></tr>`).join("")}</tbody>`;
for (const w of [zh, en]) {
  const lists: Record<string, string> = {
    whiles: rows(w.whiles), leaves: rows(w.leaves), dailyTabs: tabs(w.daily), peopleTabs: tabs(w.peopleTabs), leaveTabs: tabs(w.leaveTabs),
    hold: w.hold.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(""),
    people: w.people.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(""),
    faq: w.faq.map(([q, a]) => `<details><summary data-count="faq">${q}</summary><p>${a}</p></details>`).join(""),
    steps: w.steps.map((s) => `<li>${s}</li>`).join(""),
    where: table(w.whereHead, w.where), device: table(w.deviceHead, w.device),
    foot: w.foot.map(([a, b]) => `<a href="${b}">${a}</a>`).join(""),
  };
  const values: Record<string, unknown> = {
    ...w, pick: pick(w === zh ? "en" : "zh"), lang2: w === zh ? "zh" : "en", dailyAlt0: w.dailyAlt[0], dailyAlt1: w.dailyAlt[1], dailyAlt2: w.dailyAlt[2],
    isleWait: w.isle.wait.replace("{n}", String(w.isle.asks.length)), isleMore: w.isle.more.replace("{n}", String(w.isle.asks.length - 1)), isleFrom: w.isle.asks[0]!.from, isleAgo: w.isle.asks[0]!.ago,
    isleAct: w.isle.act, isleText: w.isle.asks[0]!.text, isleNo: w.isle.no, isleYes: w.isle.yes, isleNames: w.isle.asks.map((a) => a.from).join(" · "), base: BASE, locale: w === zh ? "zh_CN" : "en_US", ogImage: w === zh ? "og.zh.jpg" : "og.en.jpg",
    ld: JSON.stringify({ "@context": "https://schema.org", "@graph": [{
      "@type": "SoftwareApplication", name: "Shikigami", alternateName: "式神", description: w.description, inLanguage: w.lang,
      url: BASE + w.path, image: BASE + "assets/icon.png", applicationCategory: "BusinessApplication", operatingSystem: "macOS, Linux, Windows",
      license: "https://opensource.org/license/mit", sameAs: "https://github.com/leeguooooo/shikigami", offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
    }, {
      "@type": "FAQPage", inLanguage: w.lang, url: BASE + w.path,
      mainEntity: w.faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
    }] }).replaceAll("<", "\\u003c"),
    json: JSON.stringify({ js: w.js, isle: w.isle, copy: w.copy, copied: w.copied, you: w.you, on: w.on }).replaceAll("<", "\\u003c"),
  };
  const html = page.replace(/\{\{(#?)(\w+)\}\}/g, (all, list, key) => {
    const x = list ? lists[key] : values[key];
    if (typeof x !== "string") throw new Error("no words for " + all);
    return x;
  });
  await Bun.write(`${dist}/${w.path}index.html`, link(html));
}
const policies = [["", "zh", zh.lang, "中文", privacyZh], ["en/", "en", en.lang, "English", privacyEn], ["ja/", "ja", "ja", "日本語", privacyJa], ["es/", "es", "es", "Español", privacyEs]] as const;
for (const [path, tag, lang, , policy] of policies) {
  const others = policies.filter((p) => p[1] !== tag).map(([to, other, , name]) => `<a href="/${to}privacy/" lang="${other}"${other === "zh" || other === "en" ? ` onclick="${pick(other)}"` : ""}>${name}</a>`).join("");
  await Bun.write(`${dist}/${path}privacy/index.html`, privacyPage(policy, lang, tag === "zh" || tag === "en" ? "../" : "/en/", others));
}
const both = [zh, en].map((w) => `<xhtml:link rel="alternate" hreflang="${w.lang}" href="${BASE}${w.path}"/>`).join("");
await Bun.write(dist + "/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${[zh, en].map((w) => `<url><loc>${BASE}${w.path}</loc>${both}</url>`).join("\n")}
${policies.map(([path]) => `<url><loc>${BASE}${path}privacy/</loc></url>`).join("\n")}
</urlset>
`);
// Shows Bing and others that a notice of a change comes from this site (publish.sh). It is public by design.
const KEY = "048a20ce8beb90ba10d36fca0a5cd469";
await Bun.write(`${dist}/${KEY}.txt`, KEY);
await Bun.write(dist + "/robots.txt", `User-agent: *\nAllow: /\nSitemap: ${BASE}sitemap.xml\n`);
// Both without a script. With one, only the language that was picked, or that the browser likes better.
const other = `var l=(document.cookie.match(/(?:^|; )lang=(zh|en)/)||[])[1]||((navigator.languages||[navigator.language]).find(function(x){return/^(zh|en)\\b/i.test(x)})||"en").slice(0,2).toLowerCase();document.documentElement.lang=l=="zh"?"zh-CN":"en";document.getElementById(l=="zh"?"en":"zh").hidden=true`;
await Bun.write(dist + "/404.html", `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>404 · Shikigami</title><body style="background:#050d2e;color:#fff6e3;font:18px/1.7 system-ui;display:grid;place-content:center;min-height:90vh;text-align:center"><p id="zh">这里没有东西。<a style="color:inherit" href="/">回首页</a></p><p id="en" lang="en">Nothing here. <a style="color:inherit" href="/en/">Home</a></p><script>${other}</script></body></html>`);

// For language models: the same words as the page, without the page.
const plain = (s: string) => s.replaceAll("<br>", " ").replace(/<a href="([^"]*)">(.*?)<\/a>/g, "[$2]($1)").replace(/<[^>]+>/g, "");
const about = (w: typeof zh, h: string[]) => `${w.description}

## ${h[0]}

${w.faq.map(([q, a]) => `### ${q}\n\n${a}`).join("\n\n")}

## ${h[1]}

${w.where.map(([a, b, c]) => `- ${a}: ${b} (${w.whereHead[2]} ${c})`).join("\n")}
${w.device.map(([a, b, c]) => `- ${a}: ${b} (${c})`).join("\n")}

## ${h[2]}

- ${w.brew}: \`brew install --adopt leeguooooo/tap/shikigami leeguooooo/tap/shikigami-app\`
- ${w.unix}: \`curl -fsSL https://raw.githubusercontent.com/leeguooooo/shikigami/main/install.sh | sh\`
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
