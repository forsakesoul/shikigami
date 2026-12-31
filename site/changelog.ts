// The page of changes in every language, and its feed, from docs/releases. Nothing is written twice: a version shows once its
// notes and its tag are there. What only concerns the making of it (tests, how to upgrade, issue numbers) stays on GitHub.
import type { zh } from "./words.ts";
import { SECTIONS, TITLES, VERSIONS } from "./notes.ts";
import { PLAIN } from "./privacy.ts";

const GH = "https://github.com/leeguooooo/shikigami", OPEN = 5, FEED = 20;
type Words = typeof zh;
export interface Release { version: string; date: string; text: string }

const NAMES: Record<string, string> = { 中文: "zh", 日本語: "ja", Español: "es", 한국어: "ko" };
const TONGUE = new RegExp("^\\*\\*(" + Object.keys(NAMES).join("|") + ")\\*\\*\\s*[:：]\\s*");
/** Paragraphs and points about testing, updating and the list of commits. */
const INSIDE = /^(?:- )?(?:\*\*)?(?:What was not tried|Not (?:yet )?tried|Not yet|Tried (?:with|on|by)|Really tried|Tested|Reading was (?:tried|tested)|Reactions were checked|Measured|Counted on|Shikigami installs this|From v\d|Run `shikigami upgrade`|\[?All changes|Details: )/;
/** The same as a sentence in the middle of a paragraph. */
const ASIDE = /^(?:Tested with|Not (?:yet )?tried|Counted on)|\b(?:was|were) not tried\b/;
/** Not to be named on the website yet. */
const LATER = /wecom|企业微信|企業微信/i;

/** The notes of one version in one language. `own`: false when a part is there only in English. */
export function notes(version: string, text: string, lang: string): { body: string; own: boolean } {
  const whole = VERSIONS[version]?.[lang];
  if (whole !== undefined) return { body: whole, own: true };
  // Paragraphs, with a block of code in one piece.
  const parts = text.replace(/\r/g, "").replace(/<!--[^]*?-->/g, "").split(/\n\s*\n(?=(?:[^`]|`(?!``)|```[\s\S]*?```)*$)/).map((p) => p.trim()).filter((p) => p !== "" && !/^# /.test(p));
  const sections: { title: string; own: Map<string, string[]>; en: string[] }[] = [{ title: "", own: new Map(), en: [] }];
  for (const part of parts) {
    const at = sections[sections.length - 1]!, head = /^##+ (.*)/.exec(part), tongue = TONGUE.exec(part);
    if (head) { sections.push({ title: head[1]!.trim(), own: new Map(), en: [] }); if (part.includes("\n")) sections[sections.length - 1]!.en.push(part.slice(part.indexOf("\n") + 1).trim()); }
    else if (tongue) { const l = NAMES[tongue[1]!]!; at.own.set(l, [...(at.own.get(l) ?? []), part.slice(tongue[0].length)]); }
    else at.en.push(part);
  }
  let own = lang === "en", missing = false;
  const out = sections.filter((s) => !/^install or upgrade$/i.test(s.title) && !LATER.test(s.title)).flatMap((s) => {
    const theirs = lang === "en" ? undefined : s.own.get(lang) ?? (SECTIONS[s.title]?.[lang] === undefined ? undefined : [SECTIONS[s.title]![lang]!]);
    const body = (theirs ?? s.en).map(tidy).filter((p) => p !== "");
    if (body.length === 0) return [];
    if (theirs !== undefined) own = true; else if (lang !== "en") missing = true;
    const title = theirs === undefined ? s.title : TITLES[s.title]?.[lang] ?? "";
    return [...(title === "" ? [] : ["### " + title]), ...body];
  });
  return { body: out.join("\n\n"), own: own && !missing };
}
/** A paragraph or a list without the points that stay on GitHub. */
function tidy(part: string): string {
  if (part.startsWith("```")) return part;
  if ((INSIDE.test(part) && !part.startsWith("- ")) || /\[All changes\]\(/.test(part)) return "";
  const points = part.split(/\n(?=- )/).filter((p) => !INSIDE.test(p) && !LATER.test(p));
  return points.map((p) => p.split(/(?<=[.!?]) (?=[A-Z])/).filter((s) => !ASIDE.test(s)).join(" ")).join("\n").replace(/ \((?:#\d+(?:, )?)+\)/g, "").replace(/\]\(\.\.\//g, "](" + GH + "/blob/main/docs/");
}
/** A full stop inside the stars keeps Chinese and Japanese from turning bold when a character follows: it moves out. */
const html = (markdown: string): string => Bun.markdown.html(markdown.replace(/\*\*([^*\n]+?)([。？！：])\*\*/g, "**$1**$2"), { noHtmlBlocks: true, noHtmlSpans: true });

/** Every version that has notes and a tag, the newest first. */
export async function releases(root: string): Promise<Release[]> {
  const listed = Bun.spawnSync(["git", "for-each-ref", "refs/tags/v*", "--format=%(refname:short) %(creatordate:short)"], { cwd: root }).stdout.toString().trim();
  const all: Release[] = [];
  for (const line of listed.split("\n")) {
    const [tag, date] = line.split(" "), file = Bun.file(`${root}/docs/releases/${tag}.md`);
    if (tag && date && await file.exists()) all.push({ version: tag.slice(1), date, text: await file.text() });
  }
  if (all.length === 0) throw new Error("no tags: git fetch --tags, the page of changes takes its dates from them");
  return all.sort((a, b) => Bun.semver.order(b.version, a.version));
}

const TEXT: Record<string, { title: string; description: string; home: string; lead: string; trial: string; english: string; feed: string; older: string; latest: (v: string, date: string) => string }> = {
  zh: { title: "更新记录", description: "式神每个版本改了什么，最新的在最前面。", home: "回首页", lead: "每个版本你能用到的变化，最新的在最前面。式神会自己更新。", trial: "Slack、钉钉、Telegram、WhatsApp，以及 Linux 和 Windows 都还是试用版。", english: "没有翻译的部分是英文。", feed: "RSS 订阅", older: "更早的版本", latest: (v, d) => `最新版 v${v}，${d}` },
  en: { title: "Changelog", description: "What changed in each version of Shikigami, the newest first.", home: "Home", lead: "What changed for you in each version, the newest first. Shikigami updates itself.", trial: "Slack, DingTalk, Telegram and WhatsApp are still trials, and so are Linux and Windows.", english: "", feed: "RSS feed", older: "Older versions", latest: (v, d) => `Latest: v${v}, ${d}` },
  ja: { title: "更新履歴", description: "式神の各バージョンで変わったこと。新しい順です。", home: "ホームへ", lead: "各バージョンで変わったことを新しい順に載せています。式神は自動で更新されます。", trial: "Slack、DingTalk、Telegram、WhatsApp と、Linux、Windows はまだ試用版です。", english: "翻訳のない部分は英語のままです。", feed: "RSS フィード", older: "以前のバージョン", latest: (v, d) => `最新版 v${v}（${d}）` },
  es: { title: "Novedades", description: "Qué cambió en cada versión de Shikigami, primero la más reciente.", home: "Inicio", lead: "Qué cambió para ti en cada versión, primero la más reciente. Shikigami se actualiza solo.", trial: "Slack, DingTalk, Telegram y WhatsApp siguen a prueba, igual que Linux y Windows.", english: "Lo que no está traducido aparece en inglés.", feed: "Canal RSS", older: "Versiones anteriores", latest: (v, d) => `Última: v${v}, ${d}` },
  ko: { title: "변경 내역", description: "시키가미 버전마다 바뀐 점. 최신 버전이 맨 위에 있습니다.", home: "홈으로", lead: "버전마다 바뀐 점을 최신순으로 적었습니다. 시키가미는 스스로 업데이트합니다.", trial: "Slack, DingTalk, Telegram, WhatsApp과 Linux, Windows는 아직 시험판입니다.", english: "번역이 없는 부분은 영어로 실었습니다.", feed: "RSS 피드", older: "이전 버전", latest: (v, d) => `최신 v${v}, ${d}` },
};
const code = (w: Words) => w.lang.slice(0, 2);
const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

/** The line beside the installation. */
export const latest = (w: Words, list: readonly Release[]): string => `${TEXT[code(w)]!.latest(list[0]!.version, list[0]!.date)} · <a href="/${w.path}changelog/">${TEXT[code(w)]!.title}</a>`;
export const changelogTitle = (w: Words): string => TEXT[code(w)]!.title;

export function changelogPage(w: Words, list: readonly Release[], base: string, tongues: string, alternates: string): string {
  const T = TEXT[code(w)]!, here = `${base}${w.path}changelog/`;
  const one = (r: Release, i: number) => {
    const n = notes(r.version, r.text, code(w)), id = "v" + r.version;
    return `<details id="${id}"${i < OPEN ? " open" : ""}><summary><h2>${id}</h2> <time datetime="${r.date}">${r.date}</time> <a href="#${id}" aria-label="${id}">#</a></summary>
${n.own ? "" : `<p><small>${T.english}</small></p>\n`}<div${n.own || /[\p{Script=Han}\p{Script=Hangul}]{4}/u.test(n.body) ? "" : ' lang="en"'}>${html(n.body)}</div></details>`;
  };
  return `<!doctype html>
<html lang="${w.lang}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${T.title} · ${w.brand}</title>
<meta name="description" content="${T.description}">
<link rel="canonical" href="${here}">
${alternates}
<link rel="alternate" type="application/rss+xml" title="${T.title} · ${w.brand}" href="${here}feed.xml">
<style>
${PLAIN}
details{border-top:1px solid #8886;padding:1rem 0}summary{cursor:pointer}summary h2{display:inline;margin:0 .5rem 0 .25rem}summary time{opacity:.75;font-size:15px}summary a{opacity:.5;text-decoration:none;padding:0 .5rem}
h3{font-size:1.05rem;margin:1.5rem 0 .5rem}pre{overflow-x:auto;padding:.75rem 1rem;background:#8882}p,li{overflow-wrap:anywhere}
</style>
<main>
<nav><a href="../">${T.home}</a>${tongues}</nav>
<h1>${T.title}</h1>
<p>${T.lead}${code(w) === "zh" || code(w) === "ja" ? "" : " "}${T.trial}</p>
<p><a href="feed.xml">${T.feed}</a> · <a href="${GH}/releases">GitHub</a></p>
${list.slice(0, OPEN).map(one).join("\n")}
${list.length > OPEN ? `<h2>${T.older}</h2>\n${list.slice(OPEN).map((r, i) => one(r, i + OPEN)).join("\n")}` : ""}
</main>
<script>
const show = () => { const d = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (d && d.localName === "details") { d.open = true; d.scrollIntoView(); } };
addEventListener("hashchange", show); show();
</script>
</html>
`;
}

export function changelogFeed(w: Words, list: readonly Release[], base: string): string {
  const T = TEXT[code(w)]!, here = `${base}${w.path}changelog/`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>${escape(T.title + " · " + w.brand)}</title><link>${here}</link><description>${escape(T.description)}</description><language>${w.lang}</language>
<atom:link href="${here}feed.xml" rel="self" type="application/rss+xml"/>
${list.slice(0, FEED).map((r) => { const link = here + "#v" + r.version, n = notes(r.version, r.text, code(w)); return `<item><title>v${r.version}</title><link>${link}</link><guid>${link}</guid><pubDate>${new Date(r.date + "T00:00:00Z").toUTCString()}</pubDate><description>${escape((n.own ? "" : `<p>${T.english}</p>`) + html(n.body))}</description></item>`; }).join("\n")}
</channel></rss>
`;
}
