// A single summary exported from Lark Minutes. No account, recorder, model or directory lookup.
import { fstatSync, readSync } from "node:fs";
import { flat, hash } from "./daily.ts";
import { findings, isMinutes, Meetings, meetingsPath, ORDERS, originOf, type Kind, type Recording } from "./meetings.ts";
import { personal } from "./notes-import.ts";
import { secretive } from "./secretive.ts";

const usage = "shikigami minutes import <ISO-time-with-zone> --summary-only < summary.txt | minutes list | minutes show <id> | minutes forget <id>";
const invalid = "Expected a short UTF-8 Lark Minutes summary with a title and labelled sections. Check for private data or transcript lines.";
const sections = new Map<string, Kind>([
  ["摘要", "open"], ["会议摘要", "open"], ["智能纪要", "open"], ["summary", "open"],
  ["决议", "decided"], ["决定", "decided"], ["decisions", "decided"],
  ["待办", "task"], ["待办事项", "task"], ["action items", "task"],
  ["待确认", "open"], ["open questions", "open"],
]);

function summary(fd: number): string {
  const stat = fstatSync(fd);
  if (!stat.isFile() || !stat.size || stat.size > 32_768) throw Error(invalid);
  const bytes = Buffer.alloc(stat.size);
  if (readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length) throw Error(invalid);
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/\r\n/g, "\n").trim();
}

function parse(at: string, text: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:Z|[+-]\d\d:\d\d)$/.test(at) || !Number.isFinite(Date.parse(at)) ||
      new Date(at.slice(0, 10)).toISOString().slice(0, 10) !== at.slice(0, 10)) throw Error(usage);
  const normalized = text.normalize("NFKC");
  if (secretive(normalized) || personal(normalized) || ORDERS.test(normalized) || /[\p{Cc}\p{Cf}]/u.test(text.replace(/[\n\t]/g, "")) ||
      /逐字稿|文字记录|转写|说话人|发言人|transcript|speaker\s*\d|\b\d{1,2}:\d\d:\d\d\b|^\s*[-*#\s]*\[?\d{1,2}:\d\d/im.test(normalized)) throw Error(invalid);
  const lines = text.split("\n").map(l => l.trim().replace(/^#{1,6}\s+/, "")).filter(Boolean);
  const title = lines.shift();
  if (!title || /[:：]/.test(title) || [...title].length > 100 || sections.has(title.toLowerCase())) throw Error(invalid);
  let kind: Kind | undefined;
  const items: { kind: Kind; text: string; quote: string }[] = [];
  for (const line of lines) {
    const next = sections.get(line.replace(/[:：]$/, "").trim().toLowerCase());
    if (next) { kind = next; continue; }
    const quote = line.replace(/^[-*•]\s+/, "");
    const length = [...quote].length;
    if (!kind || length < 4 || length > 120 || items.length >= 40 || /[:：]/.test(quote)) throw Error(invalid);
    items.push({ kind, text: quote, quote });
  }
  // Reuse grounding, instruction rejection and uncertainty checks. Never infer an owner or deadline.
  const found = findings(JSON.stringify({ items }), text, Date.parse(at));
  if (!found?.length || found.length !== items.length) throw Error(invalid);
  const r: Recording = {
    id: "minutes:" + hash(Date.parse(at) + "\n" + title), version: hash(text), title: "Lark Minutes · " + flat(title, 100),
    at, exact: true, seconds: null, place: null, source: { app: "lark", name: "Lark Minutes" },
    text: "", tasks: [], decisions: [], skipped: false,
  };
  return { r, found };
}

export function minutes(args: string[], env: NodeJS.ProcessEnv, fd = 0) {
  const [verb, value, consent] = args;
  const input = verb === "import" && args.length === 3 && value && consent === "--summary-only" ? parse(value, summary(fd)) : undefined;
  if (!input && !(verb === "list" && args.length === 1) &&
      !((verb === "show" || verb === "forget") && args.length === 2 && value && /^minutes:[a-f0-9]{24}$/.test(value))) throw Error(usage);
  const store = new Meetings(meetingsPath(env));
  try {
    if (input) {
      const { r, found } = input;
      const count = store.put(r, found, Date.now()).length;
      return { id: r.id, count };
    }
    const all = store.list().filter(isMinutes);
    if (verb === "list") return all.map(m => ({ id: m.id, at: new Date(m.at).toISOString(), count: m.items.length }));
    const m = all.find(x => x.id === value);
    if (!m) throw Error("Lark Minutes entry not found");
    if (verb === "forget") return { removed: store.forget(m.id) };
    return { source: originOf(m), items: m.items };
  } finally { store.close(); }
}
