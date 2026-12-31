// Four things. /mac leads to the newest app. /latest.json says the newest version and what each brought; nobody is counted there. /install.sh and /install.ps1 lead to the scripts on GitHub, and how often each was fetched is counted.
// And "/": Chinese is there, the others under /en/, /ja/, /es/ and /ko/. Whoever reads no Chinese goes to their own, unless
// they chose. A crawler sends no Accept-Language and gets the page at the address it asked for, so every language stays findable.
import { INSTALLERS, INSTALLER_BOT } from "../stats/site.ts";
import { statement, type Env as Stats } from "../stats/worker.ts";
import { newest } from "./latest.ts";

type Env = { ASSETS: { fetch(request: Request): Promise<Response> } } & Partial<Stats>;
type Context = { waitUntil(work: Promise<unknown>): void };
export type Lang = "zh" | "en" | "ja" | "es" | "ko";

/** What was picked with the link in the header, or else what the browser likes best of the five. Undefined: it does not say. */
export function wanted(cookie: string | null, accept: string | null): Lang | undefined {
  const chosen = /(?:^|;\s*)lang=(zh|en|ja|es|ko)(?:;|$)/.exec(cookie ?? "")?.[1];
  if (chosen) return chosen as Lang;
  const tags = (accept ?? "").split(",").map((x) => {
    const [tag = "", ...rest] = x.trim().toLowerCase().split(/\s*;\s*/), q = Number(rest.find((r) => r.startsWith("q="))?.slice(2) ?? 1);
    return { tag, q: Number.isFinite(q) ? q : 0 };
  }).filter((x) => x.tag !== "" && x.tag !== "*" && x.q > 0).sort((a, b) => b.q - a.q);
  if (tags.length === 0) return undefined;
  // None of them, such as French: English.
  return (tags.find((x) => /^(?:zh|en|ja|es|ko)(?:-|$)/.test(x.tag))?.tag.slice(0, 2) ?? "en") as Lang;
}

const SCRIPTS = "https://raw.githubusercontent.com/leeguooooo/shikigami/main";
/** One more for the day. The address is only compared in the memory of Cloudflare's rate limiter, as in ../stats/worker.ts. */
async function fetched(what: string, request: Request, env: Env): Promise<void> {
  try {
    if (request.method !== "GET" || INSTALLER_BOT.test(request.headers.get("User-Agent") ?? "")) return;
    if (!(await env.LIMIT!.limit({ key: "install " + (request.headers.get("CF-Connecting-IP") ?? "") })).success) return;
    await env.DB!.prepare(statement([what], "site")).bind(new Date().toISOString().slice(0, 10), '$."' + what + '"').run();
  } catch { /* the script matters, the number does not */ }
}

const RELEASES = "https://github.com/leeguooooo/shikigami/releases", CASK = "https://raw.githubusercontent.com/leeguooooo/homebrew-tap/main/Casks/shikigami-app.rb";
/** The disk image of the newest app. GitHub's "latest" is the command, so its version is read where Homebrew does. Without one: the list, to pick from. */
export async function mac(get: (url: string, init?: object) => Promise<Response> = fetch): Promise<string> {
  try {
    const r = await get(CASK, { signal: AbortSignal.timeout(3_000), cf: { cacheTtl: 300 } }), v = r.ok ? /^\s*version "(\d+\.\d+\.\d+)"$/m.exec(await r.text())?.[1] : undefined;
    if (v) return `${RELEASES}/download/app-v${v}/shikigami-${v}.dmg`;
  } catch { /* the list, then */ }
  return RELEASES + "?q=app-v";
}

export default {
  async fetch(request: Request, env: Env, ctx?: Context): Promise<Response> {
    const url = new URL(request.url), script = Object.hasOwn(INSTALLERS, url.pathname) ? INSTALLERS[url.pathname] : undefined;
    if (script !== undefined) {
      const counted = fetched(script, request, env); // nobody waits for it
      ctx?.waitUntil(counted);
      return new Response(null, { status: 302, headers: { Location: SCRIPTS + url.pathname, "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/latest.json") {
      const [page, latest] = await Promise.all([env.ASSETS.fetch(new Request(url)), newest()]); // whatever was asked, a HEAD too: its body is read here
      if (!page.ok) return page;
      return Response.json({ ...(latest ? { latest } : {}), versions: await page.json() }, { headers: { "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/mac") return new Response(null, { status: 302, headers: { Location: await mac(), "Cache-Control": "no-store" } });
    const from = request.headers.get("Referer");
    // From a page of this site it was the link to Chinese, also where scripts and cookies are off.
    const here = from !== null && URL.canParse(from) && new URL(from).origin === url.origin;
    const vary = "Accept-Language, Cookie, Referer";
    const lang = url.pathname === "/" && !here ? wanted(request.headers.get("Cookie"), request.headers.get("Accept-Language")) : undefined;
    if (lang !== undefined && lang !== "zh")
      return new Response(null, { status: 302, headers: { Location: `/${lang}/` + url.search, Vary: vary, "Cache-Control": "private, no-store" } });
    const page = await env.ASSETS.fetch(request), out = new Response(page.body, page);
    out.headers.set("Vary", vary);
    return out;
  },
};
