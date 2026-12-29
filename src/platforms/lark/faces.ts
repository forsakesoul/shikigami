// The pictures people chose for themselves, for the app's own window: from Lark for colleagues and groups, from the comments on
// Douyin for those who write there, from WeChat's own contacts. Files on this Mac that only the user can read. No model and no phone gets them. They need
// no learning from chats: only the names and IDs that are here anyway are asked for.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Database } from "bun:sqlite";

export interface Want { key: string; name: string; /** Where it is, if that is known already. */ url?: string }
interface Face { file?: string; /** Not looked at again before then. */ next: number; fails?: number }
interface Kept { items: Record<string, Face>; groups?: number; /** Lark does not answer or let us ask: not before then. */ wait?: number; /** The same for WeChat. */ wechat?: number }
type Store = { db: Database; get<T>(key: string): T | undefined; set(key: string, value: unknown): void };

const DAY = 864e5, WEEK = 7 * DAY, MINUTES = 10 * 60_000, MAX = 512 * 1024, PEOPLE = 200;
/** Renewed in one round, those never looked for in one round, and how many at the same time. */
const ROUND = 10, FIRST = 60, AT_ONCE = 3;
/** The platforms' own servers for pictures. */
const HOSTS = /(?:^|\.)(?:feishucdn\.com|larksuitecdn\.com|douyinpic\.com)$|^(?:(?:wx|thirdwx)\.qlogo\.cn|mmhead\.(?:c2c|hk)\.wechat\.com)$/;
/** Beside the store that says whose they are. */
export function facesDir(desk: Pick<Store, "db">): string {
  const at = desk.db.filename;
  if (!at || at === ":memory:") throw Error("A store without a place");
  return join(dirname(at), "faces");
}

export function allowed(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 2_000) return false;
  try { const u = new URL(url); return u.protocol === "https:" && u.port === "" && u.username === "" && u.password === "" && HOSTS.test(u.hostname); } catch { return false; }
}
/** By what is in it, whatever the server calls it. */
export function kind(b: Uint8Array): "png" | "jpg" | "gif" | "webp" | undefined {
  const at = (i: number, s: string) => [...s].every((c, j) => b[i + j] === c.charCodeAt(0));
  if (b[0] === 0x89 && at(1, "PNG\r\n")) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (at(0, "GIF8")) return "gif";
  return at(0, "RIFF") && at(8, "WEBP") ? "webp" : undefined;
}
/** Nothing of the user's goes along, and nobody sends us elsewhere. */
async function download(url: string, get: typeof fetch): Promise<Uint8Array | undefined> {
  if (!allowed(url)) return undefined;
  try {
    const r = await get(url, { redirect: "error", credentials: "omit", headers: { accept: "image/png,image/jpeg" }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok || !r.body || Number(r.headers.get("content-length") ?? 0) > MAX) return undefined;
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) { if ((size += p.length) > MAX) return undefined; parts.push(p); }
    return Buffer.concat(parts);
  } catch { return undefined; }
}

const kept = (desk: Store): Kept => desk.get<Kept | null>("faces") ?? { items: {} };
/** Which file shows whom. */
export const facesOf = (desk: Store): Record<string, string> => Object.fromEntries(Object.entries(kept(desk).items).flatMap(([k, f]) => (f.file ? [[k, f.file]] : [])));
/** All of them, gone. */
export function forgetFaces(desk: Store): void {
  desk.db.run("delete from local where k='faces'");
  if (desk.db.filename && desk.db.filename !== ":memory:") rmSync(facesDir(desk), { recursive: true, force: true });
}

export interface Source {
  /** Asks Lark, as the user. Throws when it fails. */
  api(...args: string[]): Promise<any>;
  /** Where the pictures of these WeChat contacts and groups are, by ID; undefined when wechat-use cannot tell. */
  wechat?(ids: ReadonlySet<string>): Promise<Map<string, string> | undefined>;
  fetch: typeof fetch;
  now(): number;
  /** May they still be kept? Asked again before anything is. */
  on(): boolean;
  rest(): Promise<unknown>;
}
/** One round: what is missing or a week old, a few at a time. True: something changed. */
export async function lookAtFaces(desk: Store, src: Source, people: readonly Want[], groups: readonly string[]): Promise<boolean> {
  if (!src.on()) return false;
  const now = src.now(), wanted = new Map([{ key: "me", name: "" }, ...people.slice(0, PEOPLE)].map((w): [string, Want] => [w.key, w]));
  let changed = false;
  const change = (work: (k: Kept) => void) => { const k = kept(desk); work(k); desk.set("faces", k); };
  const due = (k: string) => now >= (kept(desk).items[k]?.next ?? 0);
  const keep = async (key: string, url: unknown) => {
    const got = allowed(url) ? await download(url, src.fetch) : undefined, type = got && kind(got);
    if (!src.on()) return; // forgotten in the meantime
    change((k) => {
      const old = k.items[key];
      if (!got || !type) {
        // A day, then a week: there may be none.
        const fails = (old?.fails ?? 0) + 1;
        k.items[key] = { ...old, fails, next: now + (fails === 1 ? DAY : WEEK) };
        return;
      }
      const file = createHash("sha256").update(key).update(got).digest("hex").slice(0, 32) + "." + type;
      if (file !== old?.file) {
        const dir = facesDir(desk), part = join(dir, file + ".part");
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        writeFileSync(part, got, { mode: 0o600 });
        renameSync(part, join(dir, file));
        changed = true;
      }
      k.items[key] = { file, next: now + WEEK };
    });
  };

  // Those who are not on the page any more, and files that nothing names.
  change((k) => {
    const all = new Set([...wanted.keys(), ...groups.map((g) => "chat:" + g)]);
    for (const key of Object.keys(k.items)) if (!all.has(key)) { delete k.items[key]; changed = true; }
    const used = new Set(Object.values(k.items).map((f) => f.file));
    try { for (const f of readdirSync(facesDir(desk))) if (!used.has(f)) rmSync(join(facesDir(desk), f), { force: true }); } catch { /* none yet */ }
  });

  const lark = async (work: () => Promise<void>) => {
    if (now < (kept(desk).wait ?? 0)) return;
    // Without the permission it stays that way; anything else may be over soon.
    try { await work(); } catch (e) { change((k) => { k.wait = now + (/scope|permission|9999167[29]/i.test(String(e)) ? DAY : MINUTES); }); }
  };
  if (due("me")) await lark(async () => { const d = await src.api("contact", "+get-user"); await keep("me", (d.user ?? d).avatar_middle); });

  // Those with no answer yet come first and many at a time, so that the page fills up at once. A renewal has time.
  const known = kept(desk).items, isNew = (k: string) => known[k] === undefined, ours = (k: string) => k.startsWith("wechat:") && !k.startsWith("wechat:@");
  const open = [...wanted.values()].filter((w) => w.key !== "me" && due(w.key) && (w.url !== undefined || ours(w.key) || (/^ou_\w+$/.test(w.key) && w.name !== "")));
  const jobs: (() => Promise<void>)[] = [...open.filter((w) => isNew(w.key)).slice(0, FIRST), ...open.filter((w) => !isNew(w.key)).slice(0, ROUND)].filter((w) => !ours(w.key)).map((w) => async () => {
    if (w.url !== undefined) return keep(w.key, w.url);
    await lark(async () => {
      const d = await src.api("api", "GET", "/open-apis/search/v1/user", "--params", JSON.stringify({ query: w.name, page_size: 20 }));
      // Found by the name, taken by the ID: others have the same name.
      const hit = (d.users as { open_id?: string; avatar?: { avatar_240?: string } }[] | undefined)?.find((u) => u.open_id === w.key);
      await keep(w.key, hit?.avatar?.avatar_240);
    });
    await src.rest();
  });
  const fresh = groups.filter((g) => due("chat:" + g)), ownGroup = (g: string) => g.endsWith("@chatroom"), larkGroups = fresh.filter((g) => !ownGroup(g));
  if (larkGroups.length > 0 && now - (kept(desk).groups ?? 0) >= DAY) jobs.push(() => lark(async () => {
    const d = await src.api("im", "+chat-list", "--types", "group", "--sort", "active_time", "--page-size", "100");
    change((k) => { k.groups = now; });
    const at = new Map((d.chats as { chat_id?: string; avatar?: unknown }[]).map((c) => [c.chat_id, c.avatar]));
    jobs.push(...larkGroups.map((g) => () => keep("chat:" + g, at.get(g))));
  }));
  // WeChat's contacts are read once for all of them.
  const friends = new Map([...open.filter((w) => ours(w.key)).map((w) => [w.key.slice("wechat:".length), w.key] as const), ...fresh.filter(ownGroup).map((g) => [g, "chat:" + g] as const)]);
  if (src.wechat && friends.size > 0 && now >= (kept(desk).wechat ?? 0)) jobs.push(async () => {
    let at: Map<string, string> | undefined;
    try { at = await src.wechat!(new Set(friends.keys())); } catch { change((k) => { k.wechat = now + MINUTES; }); return; }
    // An older wechat-use: nobody is marked as without a picture, for it may be upgraded.
    if (at === undefined) { change((k) => { k.wechat = now + 6 * MINUTES; }); return; }
    jobs.push(...[...friends].map(([id, key]) => () => keep(key, at.get(id)?.replace(/^http:/, "https:"))));
  });
  let busy = 0;
  const work = async () => {
    while (src.on()) {
      const job = jobs.shift();
      // One that is under way may bring more.
      if (job === undefined) { if (busy === 0) return; await Bun.sleep(20); continue; }
      busy++;
      try { await job(); } finally { busy--; }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return changed;
}
