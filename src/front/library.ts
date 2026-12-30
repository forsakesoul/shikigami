// What the front desk may answer from: files that the user chose, and one public GitHub repository of theirs. The AI never
// names a file or an address. It gets numbered lists and picks numbers, and this file does the reading.
import { readFileSync, statSync } from "node:fs";
import { basename, isAbsolute } from "node:path";

/** m: from the user's files. d: a document of the repository. i: an issue, which strangers wrote. */
/** m, d: the owner's own. i: issues of strangers. a: what the owner answered here before. r: what this person reported. */
export interface Source { id: string; kind: "m" | "d" | "i" | "a" | "r"; title: string; text: string; url?: string }
export const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
export const FILES = 5, FILE_MAX = 100_000;
const SECTION = 6_000, SECTIONS = 80, DOC = 20_000, DOCS = 60, HOUR = 60 * 60_000, CALL_MS = 15_000;

/** Whether this can be one of the user's files: text in Markdown or plain, and not too much of it. */
export function fileTrouble(path: string): "path" | "kind" | "big" | undefined {
  if (!isAbsolute(path) || !/\.(md|markdown|txt)$/i.test(path)) return "kind";
  try { const s = statSync(path); return !s.isFile() ? "path" : s.size > FILE_MAX ? "big" : undefined; } catch { return "path"; }
}
/** The files in parts, one for each heading, so that an answer can say which part it comes from. */
export function materials(files: readonly string[]): Source[] {
  const out: Source[] = [];
  for (const path of files) {
    if (fileTrouble(path)) continue;
    let text: string;
    try { text = readFileSync(path, "utf8"); } catch { continue; }
    let title = basename(path), lines: string[] = [], code = false;
    const put = () => { const t = lines.join("\n").trim(); if (t) out.push({ id: "m" + (out.length + 1), kind: "m", title: title.slice(0, 200), text: t.slice(0, SECTION) }); lines = []; };
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*(```|~~~)/.test(line)) code = !code;
      const head = code ? null : /^#{1,4}\s+(.+)$/.exec(line);
      if (head) { put(); title = head[1]!.trim(); } else lines.push(line);
    }
    put();
  }
  return out.slice(0, SECTIONS);
}

/** Only words: nothing that GitHub would take for a part of the question, such as another repository. */
export const searchWords = (x: string): string => (x.normalize("NFKC").match(/[\p{L}\p{N}_-]+/gu) ?? []).map((w) => w.replace(/^-+/, "")).filter((w) => w.length > 1 && w.length <= 30 && !/^(?:AND|OR|NOT)$/.test(w)).slice(0, 6).join(" ");

/** Reads without signing in, so whatever is not public stays out of reach. */
export class Library {
  private docs = new Map<string, { at: number; list: string[] }>();
  constructor(private fetchImpl: typeof fetch = fetch, private now: () => number = Date.now) {}
  private async get(url: string, signal: AbortSignal): Promise<Response> {
    const r = await this.fetchImpl(url, { headers: { "user-agent": "shikigami", accept: "application/vnd.github+json, text/plain" }, credentials: "omit", signal: AbortSignal.any([signal, AbortSignal.timeout(CALL_MS)]) });
    if (!r.ok) throw Error("GitHub answered " + r.status);
    return r;
  }
  /** Whether there is such a repository in public. */
  async known(repo: string, signal: AbortSignal): Promise<boolean> {
    if (!REPO.test(repo)) return false;
    return ((await (await this.get("https://api.github.com/repos/" + repo, signal)).json()) as { private?: unknown }).private === false;
  }
  /** The documents: README first, then docs. */
  async list(repo: string, signal: AbortSignal): Promise<string[]> {
    if (!REPO.test(repo)) return [];
    const had = this.docs.get(repo);
    if (had && this.now() - had.at < HOUR) return had.list;
    const got = (await (await this.get("https://api.github.com/repos/" + repo + "/git/trees/HEAD?recursive=1", signal)).json()) as { tree?: { path?: unknown; type?: unknown; size?: unknown }[] };
    const list = (got.tree ?? []).flatMap((x) => (x.type === "blob" && typeof x.path === "string" && x.path.length <= 200 && !/[\p{Cc}]/u.test(x.path) && Number(x.size) <= 300_000 && (/^[^/]+\.md$/i.test(x.path) || /^docs?\/.+\.md$/i.test(x.path)) ? [x.path] : []))
      .sort((a, b) => Number(!/^readme/i.test(a)) - Number(!/^readme/i.test(b)) || a.localeCompare(b)).slice(0, DOCS);
    this.docs.set(repo, { at: this.now(), list });
    return list;
  }
  async doc(repo: string, path: string, id: string, signal: AbortSignal): Promise<Source> {
    const at = path.split("/").map(encodeURIComponent).join("/");
    const text = await (await this.get("https://raw.githubusercontent.com/" + repo + "/HEAD/" + at, signal)).text();
    return { id, kind: "d", title: path, text: text.slice(0, DOC), url: "https://github.com/" + repo + "/blob/HEAD/" + at };
  }
  /** closed: when. done: as completed, not as something that will not be done. */
  async issue(repo: string, number: number, signal: AbortSignal): Promise<{ closed?: number; done: boolean }> {
    const x = (await (await this.get("https://api.github.com/repos/" + repo + "/issues/" + number, signal)).json()) as { state?: unknown; state_reason?: unknown; closed_at?: unknown }, at = Date.parse(String(x.closed_at));
    return { ...(x.state === "closed" && Number.isFinite(at) ? { closed: at } : {}), done: x.state_reason === "completed" };
  }
  async release(repo: string, signal: AbortSignal): Promise<{ tag: string; at: number } | undefined> {
    const x = (await (await this.get("https://api.github.com/repos/" + repo + "/releases/latest", signal)).json()) as { tag_name?: unknown; published_at?: unknown }, at = Date.parse(String(x.published_at));
    return typeof x.tag_name === "string" && /^[\w.+-]{1,60}$/.test(x.tag_name) && Number.isFinite(at) ? { tag: x.tag_name, at } : undefined;
  }
  async issues(repo: string, words: string, signal: AbortSignal): Promise<Source[]> {
    const q = searchWords(words);
    if (q === "" || !REPO.test(repo)) return [];
    const got = (await (await this.get("https://api.github.com/search/issues?per_page=5&q=" + encodeURIComponent(q + " repo:" + repo + " is:issue"), signal)).json()) as { items?: { number?: unknown; title?: unknown; state?: unknown; body?: unknown }[] };
    return (got.items ?? []).slice(0, 5).flatMap((x) => (typeof x.number === "number" ? [{ id: "i" + x.number, kind: "i" as const, title: "#" + x.number + " " + String(x.title ?? "").slice(0, 200) + " (" + (x.state === "closed" ? "closed" : "open") + ")", text: String(x.body ?? "").slice(0, 1_500), url: "https://github.com/" + repo + "/issues/" + x.number }] : []));
  }
}
