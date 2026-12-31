// Takes the anonymous count. A report is taken apart at once into sums for the day and is not kept, so nothing here
// says what belonged together on one computer. No address, no User-Agent, no log. There is no way to read it from outside.
// The website's visits (site.ts) come in beside it and go into a table of their own.
import { checked, week, type Report } from "./fields.ts";
import { SITE, visited, visitSums } from "./site.ts";

interface Statement { bind(...values: unknown[]): { run(): Promise<unknown> } }
export interface Env { DB: { prepare(sql: string): Statement }; LIMIT: { limit(what: { key: string }): Promise<{ success: boolean }> } }
/** Longer than any report that passes. */
const LARGEST = 1024;
/** So many versions in a day are real. More are made up, and go under "other". */
const VERSIONS = 200;

/** The sums that one report adds one to. */
export function sums(r: Report, country: string, now: number): string[] {
  const has = (what: string, x: boolean) => (x ? [what] : []);
  return [
    "computers", ...has("week", r.first_this_week), ...has("month", r.first_this_month),
    "version:" + r.shikigami, "app:" + (r.app || "none"), "system:" + r.system + "-" + r.chip, "language:" + r.language, "country:" + country,
    ...r.chats.map((c) => "chat:" + c), ...has("chat:none", !r.chats.length), "oncall:" + (r.oncall ? "on" : "off"),
    ...(r.v >= 2 ? ["step:" + r.step, "sent:" + (r.sent ? "yes" : "no"), "drafted:" + (r.drafted ? "yes" : "no"), ...r.faults!.map((f) => "fault:" + f), ...has("fault:none", !r.faults!.length), "ai:" + r.ai] : []),
    // Who stays: only the week of installation against the week of use.
    ...has("kept:" + r.installed + ">" + week(now), r.first_this_week),
  ];
}

/** One row a day with all its sums, so a report costs one written row. The names are from the lists in fields.ts and site.ts. */
export function statement(names: string[], table: "days" | "site" = "days"): string {
  const at = names.map((name, i) => {
    const p = "?" + (i + 2), kind = /^(version|app):/.exec(name)?.[0];
    return !kind ? p : "case when json_type(n, " + p + ") is null and (select count(*) from json_each(n) where key glob '" + kind + "*') >= " + VERSIONS + " then '$.\"" + kind + "other\"' else " + p + " end";
  });
  return "insert into " + table + "(day, n) values(?1, json_set('{}'" + names.map((_, i) => ", ?" + (i + 2) + ", 1").join("") + ")) on conflict(day) do update set n = json_set(n" +
    at.map((p) => ", " + p + ", coalesce(json_extract(n, " + p + "), 0) + 1").join("") + ")";
}

async function body(request: Request): Promise<unknown> {
  if (!request.body) return null;
  const parts: Uint8Array[] = []; let size = 0;
  for await (const part of request.body as unknown as AsyncIterable<Uint8Array>) { if ((size += part.length) > LARGEST) return null; parts.push(part); }
  try { return JSON.parse(await new Blob(parts as BlobPart[]).text()); } catch { return null; }
}
const answer = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url), site = pathname === "/site";
    if (!site && pathname !== "/v1") return answer(404);
    if (request.method !== "POST") return answer(405);
    // Pages from elsewhere, such as a preview, do not count, and nobody who asked not to be counted.
    if (site && request.headers.get("origin") !== SITE) return answer(403);
    if (site && (request.headers.get("dnt") === "1" || request.headers.get("sec-gpc") === "1")) return answer(204);
    // The address is only compared in the memory of Cloudflare's rate limiter, for a minute. It is not stored.
    if (!(await env.LIMIT.limit({ key: (site ? "site " : "") + (request.headers.get("cf-connecting-ip") ?? "") })).success) return answer(429);
    const now = Date.now(), said = await body(request), add = async (names: string[], table: "days" | "site") => {
      try { await env.DB.prepare(statement(names, table)).bind(new Date(now).toISOString().slice(0, 10), ...names.map((x) => '$."' + x + '"')).run(); } catch { return answer(503); }
      return answer(204);
    };
    if (site) { const visit = visited(said); return visit ? add(visitSums(visit), "site") : answer(400); }
    const report = checked(said, now);
    if (!report) return answer(400);
    const from = (request as { cf?: { country?: unknown } }).cf?.country, country = typeof from === "string" && /^[A-Z]{2}$/.test(from) ? from : "XX";
    return add(sums(report, country, now), "days");
  },
};
