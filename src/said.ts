// What another program said when it failed, in one line that the user may read: without keys, addresses and their home folder.
import { redact } from "./report.ts";

/** redact() breaks each @ with one, for GitHub. Here nobody is notified. */
const ZERO_WIDTH = String.fromCharCode(0x200b);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** The words in an answer that is JSON. */
function within(v: unknown): string {
  if (typeof v === "string") return v;
  if (!isObject(v)) return "";
  for (const k of ["error", "message", "msg", "error_code"]) { const said = within(v[k]); if (said !== "") return said; }
  return "";
}
/** Empty when it said nothing. secrets: what it was given and may have repeated. */
export function saidBy(raw: string, ...secrets: string[]): string {
  let text = raw.replace(/\p{Cc}\[[\d;]*m/gu, "").trim();
  const at = text.indexOf("{");
  if (at >= 0) try { text = within(JSON.parse(text.slice(at))) || text; } catch { /* not JSON */ }
  text = text.split("\n").map((x) => x.trim()).filter((x) => x !== "").at(-1) ?? "";
  for (const s of secrets) if (s.trim() !== "") text = text.replaceAll(s.trim(), "[secret]");
  text = redact(text).text.replaceAll(ZERO_WIDTH, "");
  return text.length > 200 ? text.slice(0, 200) + "…" : text;
}
