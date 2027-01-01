// Only summaries of matters already on the daily reports. Never serialize
// a memory hit, a transcript, a recording, or the graph itself to a phone.
import type { Thing } from "../matters.ts";
import { secretive } from "../secretive.ts";

const normalize = (s: string) => s.normalize("NFKC").trim().toLowerCase();
function safe(s: string): boolean {
  const normalized = s.normalize("NFKC").replace(/[\p{Cf}\p{Cc}]/gu, "");
  return !secretive(s) && !secretive(normalized) && !/@|(?:\d[ .()-]*){7}|\b(?:wxid_|ou_|oc_)/i.test(normalized);
}
export function phoneMatters(list: readonly Thing[], query: string, offset: number) {
  const q = normalize(query), start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
  const rows = [];
  let total = 0;
  for (const t of list) {
    if (!t.title.trim() || !safe(t.title)) continue;
    const title = t.title.slice(0, 160), outcome = safe(t.outcome) ? t.outcome.slice(0, 400) : "";
    if (q && !normalize(title + "\n" + outcome).includes(q)) continue;
    if (total++ < start || rows.length >= 30) continue;
    rows.push({ title, outcome, state: t.state, to: new Date(t.to).toISOString() });
  }
  return { matters: rows, total };
}
